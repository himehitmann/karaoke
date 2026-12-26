"""Compare two local voice-benchmark52 runs without publishing any vocal sample.

Arguments are the reference run, candidate run and report directory.
The same Praat configuration is used for both runs. No octave folding.
"""
import argparse
import csv
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
import parselmouth
from scipy.io import wavfile

RATE = 22050
CASES = ("soprano", "soprano_pop", "soprano_electro", "alto", "france", "fr_aigu", "kokoro_fr")


def read(path):
    rate, pcm = wavfile.read(path)
    if rate!=RATE or pcm.ndim!=1 or pcm.dtype!=np.int16:
        raise ValueError(f"WAV mono 22 050 Hz PCM 16 bits requis pour {path}")
    return pcm.astype(float)/32768


def pitch(x):
    p = parselmouth.Sound(x,sampling_frequency=RATE).to_pitch_ac(
        time_step=.01, pitch_floor=60, pitch_ceiling=1000)
    return p.xs(),p.selected_array["frequency"]


def spectral_peak(x, t, low, high):
    """Hann window of 80 ms, zero padded for 1 Hz interpolation."""
    length=round(.08*RATE)
    start=round(t*RATE-length/2)
    piece=x[start:start+length]
    magnitudes=np.abs(np.fft.rfft(piece*np.hanning(length),RATE))
    return int(low+np.argmax(magnitudes[low:high+1]))


def distance(x,y):
    # Both files share the same sample rate and time origin.
    mask=(x>0)&(y>0)
    errors=np.abs(1200*np.log2(x[mask]/y[mask]))
    return dict(voisees=int((x>0).sum()),communes=int(mask.sum()),
                couverture_pct=100*mask.sum()/(x>0).sum(),
                erreur_mediane_cents=np.median(errors),
                erreur_p90_cents=np.percentile(errors,90),
                justesse_50c_pct=100*(errors<=50).mean())


def export(path, records):
    with path.open("w",encoding="utf-8-sig",newline="") as out:
        writer=csv.DictWriter(out,fieldnames=list(records[0]))
        writer.writeheader()
        for row in records:
            writer.writerow({k:round(v,5) if isinstance(v,(float,np.floating)) else v for k,v in row.items()})


def timbre(reference, paths):
    """Apply one fixed version of Hime's spectral envelope metric to both takes."""
    script = r"""
const fs=require("node:fs");
const worker=fs.readFileSync(process.argv[1],"utf8");
const {voiceColourProfile,voiceColourDistance}=Function("self",worker+
  "\nreturn {voiceColourProfile,voiceColourDistance}")({postMessage(){}});
function profile(file){
  const b=fs.readFileSync(file);
  if(b.toString("ascii",36,40)!=="data"||b.readUInt32LE(24)!==22050||
      b.readUInt16LE(22)!==1||b.readUInt16LE(34)!==16)throw Error("WAV PCM mono attendu");
  const x=Float32Array.from(new Int16Array(b.buffer,b.byteOffset+44,(b.length-44)/2),s=>s/32768);
  return voiceColourProfile(x,22050)
}
const ref=profile(process.argv[2]);
console.log(JSON.stringify(process.argv.slice(3).map(p=>voiceColourDistance(profile(p),ref))));
"""
    worker=Path(__file__).resolve().parents[1]/"clone-worker.js"
    return json.loads(subprocess.check_output(["node","-e",script,worker,reference,*paths]))


def compare(baseline, candidate, report):
    report.mkdir(exist_ok=True,parents=True)
    records, passage = [], []
    def scores(folder):
        rows=map(json.loads,(folder/"metrics.jsonl").read_text().splitlines())
        return {r["key"]:r for r in rows if r["method"]=="clone"}
    modes=[("732a4bc",baseline,scores(baseline)),("53",candidate,scores(candidate))]
    cases=json.loads((baseline/"manifest.json").read_text())["cases"]
    targets={c["key"]:c["target"]+".wav" for c in cases}
    for key in CASES:
        # Use the same clean microphone reference as the initial study.
        source="soprano" if key.startswith("soprano_") else key
        dry=read(baseline/(source+".wav"))
        t,x=pitch(dry)
        original=(baseline/(key+"-clone.wav")).read_bytes()
        if (baseline/targets[key]).read_bytes()!=(candidate/targets[key]).read_bytes():
            raise ValueError("La cible diffère pour "+key)
        distances=timbre(baseline/targets[key],[folder/(key+"-clone.wav") for _,folder,_ in modes])
        for (label,folder,metrics),colour in zip(modes,distances,strict=True):
            path=folder/(key+"-clone.wav")
            data=path.read_bytes()
            row=metrics[key]
            if key.startswith("soprano_"):
                control=key+"-split.wav"
            else:
                control=key+".wav"
            if (baseline/control).read_bytes()!=(folder/control).read_bytes():
                raise ValueError("Les pistes d’entrée diffèrent pour "+key)
            if abs(row["before"]-modes[0][2][key]["before"])>1e-5:
                raise ValueError("Profil initial différent pour "+key)
            wet=read(path)
            if len(wet)!=len(dry):
                raise ValueError("Durée modifiée pour "+key)
            _,y=pitch(wet)
            records.append(dict(cas=key,version=label,duree_s=len(wet)/RATE,**distance(x,y),
                                distance_enveloppe=colour,cos_entree_cible=row["before"],cos_sortie_cible=row["after"],
                                identique_a_732a4bc=int(data==original),sha256=hashlib.sha256(data).hexdigest()))
            if key!="soprano":
                continue
            for i in np.flatnonzero(((t>=5.03)&(t<5.10))|((t>=1.30)&(t<1.31))):
                passage.append(dict(version=label,seconde=t[i],praat_source_hz=x[i],praat_sortie_hz=y[i],
                    ecart_cents=abs(1200*np.log2(y[i]/x[i])) if y[i] and x[i] else None,
                    pic_source_80_700_hz=spectral_peak(dry,t[i],80,700),
                    pic_sortie_80_700_hz=spectral_peak(wet,t[i],80,700)))
    export(report/"comparaison.csv",records)
    export(report/"passage.csv",passage)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("baseline","candidate","report"):
        parser.add_argument(name,type=Path)
    args=parser.parse_args()
    compare(args.baseline,args.candidate,args.report)
