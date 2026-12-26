"""Offline transcript control using the bundled Whisper-base Q8 ONNX weights.

This CPU test uses greedy no-timestamp decoding, separate from the UI's
word aligner. It reads no expected text while decoding. Requires ONNX Runtime.
"""
import json
import os
import re
from pathlib import Path
import sys
import time

import numpy as np
from scipy import signal
from scipy.io import wavfile
import onnxruntime as rt

ROOT = Path(__file__).resolve().parents[1]/"recognition/models/Xenova/whisper-base"
CFG = json.loads((ROOT/"generation_config.json").read_text())
PARTS = json.loads((ROOT/"onnx/parts.json").read_text())
VOCAB = json.loads((ROOT/"tokenizer.json").read_text())["model"]["vocab"]


def load(model_file):
    spec = PARTS[model_file]
    data = b"".join((ROOT/"onnx"/(model_file+"."+str(i))).read_bytes() for i in range(spec["count"]))
    if len(data)!=spec["size"]:
        raise ValueError(model_file)
    options = rt.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    return rt.InferenceSession(data, sess_options=options, providers=["CPUExecutionProvider"])


def byte_tokens():
    # Invert the byte-to-Unicode alphabet of Whisper's BPE vocabulary.
    plain = list(range(33,127))+list(range(161,173))+list(range(174,256))
    remap = {chr(i):i for i in plain}
    remap.update({chr(256+k):v for k,v in enumerate(i for i in range(256) if i not in plain)})
    return {i:bytes(remap[c] for c in piece) for piece,i in VOCAB.items() if i<CFG["eos_token_id"]}


def filters():
    # Slaney's linear low frequencies and logarithmic upper range, area normalised.
    slope = np.log(6.4)/27
    mel = np.linspace(0,15+np.log(8)/slope,82)
    hz = np.where(mel<15,mel*200/3,1000*np.exp((mel-15)*slope))
    f = np.linspace(0,8000,201)[None,:]
    lo, mid, hi = hz[:-2,None],hz[1:-1,None],hz[2:,None]
    return np.maximum(0,np.minimum((f-lo)/(mid-lo),(hi-f)/(hi-mid)))*2/(hi-lo)


def features(samples, mel):
    x = np.pad(samples,(0,480000-len(samples)))
    frame = np.lib.stride_tricks.sliding_window_view(np.pad(x,200,mode="reflect"),400)[::160][:-1]
    power = np.abs(np.fft.rfft(frame*np.hanning(401)[:-1],axis=1))**2
    log = np.log10(np.maximum(1e-10,mel@power.T))
    return ((np.maximum(log,log.max()-8)+4)/4).astype(np.float32)[None,:,:]


def chunks(samples):
    while len(samples)>480000:
        # Among the last four seconds of a 29 s window cut in the quietest 50 ms.
        quiet = np.mean(samples[400000:464000].reshape((-1,800))**2,axis=1)
        cut = 400000+800*int(quiet.argmin())+400
        yield samples[:cut]
        samples = samples[cut:]
    if len(samples):
        yield samples


class Recognizer:
    def __init__(self):
        rt.disable_telemetry_events()
        self.encoder = load("encoder_model_quantized.onnx")
        self.decoder = load("decoder_model_merged_quantized.onnx")
        self.tokens = byte_tokens()
        self.mel = filters()
        self.outputs = [o.name for o in self.decoder.get_outputs() if o.name.startswith("present.")]

    def greedy(self, samples, lang):
        hidden, = self.encoder.run(["last_hidden_state"],{"input_features":features(samples,self.mel)})
        prompt = [CFG["decoder_start_token_id"],CFG["lang_to_id"]["<|"+lang+"|>"],
                  CFG["task_to_id"]["transcribe"],CFG["no_timestamps_token_id"]]
        inputs = {x.name:np.empty((1,8,0,64),np.float32) for x in self.decoder.get_inputs()
                  if x.name.startswith("past_key_values.")}
        inputs.update(input_ids=np.array([prompt],np.int64),encoder_hidden_states=hidden)
        text = bytearray()
        for step in range(CFG["max_length"]-len(prompt)):
            inputs["use_cache_branch"] = np.array([bool(step)])
            outs = [o for o in self.outputs if not step or ".encoder." not in o]
            logits,*cache = self.decoder.run(["logits",*outs],inputs)
            for name,value in zip(outs,cache):
                inputs[name.replace("present.","past_key_values.")] = value
            scores = logits[0,-1,:CFG["eos_token_id"]+1]
            scores[[i for i in CFG["suppress_tokens"] if i<len(scores)]] = -np.inf
            if not step:
                scores[CFG["begin_suppress_tokens"]] = -np.inf
            token = int(scores.argmax())
            if token==CFG["eos_token_id"]:
                return text.decode(errors="replace").strip(),False
            text.extend(self.tokens[token])
            inputs["input_ids"] = np.array([[token]],np.int64)
        return text.decode(errors="replace").strip(),True

    def decode(self, path, lang, end_sample=None):
        rate,audio = wavfile.read(path)
        if audio.ndim!=1 or audio.dtype!=np.int16:
            raise ValueError("Mono PCM 16 bits attendu")
        samples = signal.resample_poly(audio[:end_sample].astype(float)/32768,16000,rate)
        parts = [self.greedy(c,lang) for c in chunks(samples)]
        return " ".join(p[0] for p in parts),any(p[1] for p in parts)


if __name__=="__main__":
    work = Path(sys.argv[1])
    (work/"native-version.txt").write_text(rt.__version__)
    output = work/"native-asr.jsonl"
    done = {json.loads(r)["name"] for r in output.read_text().splitlines()} if output.exists() else set()
    recognizer = Recognizer()
    include = re.compile(os.getenv("BENCH_ONLY", "."))
    for test in sorted(json.loads((work/"manifest.json").read_text())["cases"],key=lambda c:c["key"]=="texte_long"):
        if not test["text"]:
            continue
        for name in [test["source"],*[test["key"]+"-"+m for m in test["methods"]]]:
            path = work/(name+".wav")
            if not include.search(name) or name in done or not path.exists():
                continue
            start = time.perf_counter()
            text,limit = recognizer.decode(path,test["lang"],test.get("asr_end_sample"))
            row = dict(name=name, text=text, token_limit=limit, elapsed_s=time.perf_counter()-start)
            with output.open("a") as out:
                out.write(json.dumps(row,ensure_ascii=False)+"\n")
            print(name, round(row["elapsed_s"],2), text[:65], flush=True)
