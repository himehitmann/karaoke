"""Generate reproducible local material and score Hime's worker outputs.

Run this file with prepare DIR, then voice-benchmark52.cjs DIR, then
voice-benchmark52-asr.py DIR and this file with score DIR REPORT_DIR. Use a private, empty DIR outside the repo.
Inputs include non-commercial choir material, see exemples/chant/CREDITS.md.
"""
import argparse
import csv
import ctypes as ct
import hashlib
import json
import re
import unicodedata
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parents[1]
RATE = 22050
DURATIONS = (3, 5, 10, 15, 30, 60, 90)
NARRATIVE = """Quand le jour se lève, les bateaux quittent le port. Le vent fait trembler les lanternes sous les fenêtres.
Près du marché, une grande horloge indique sept heures. Les premières clientes choisissent des fruits et des fleurs.
Une musicienne accorde sa guitare devant la vieille fontaine. Son amie frappe doucement sur un tambour.
La chanson commence avec quatre notes rapides, puis les voix entrent ensemble. Les passants sourient.
Je marche jusqu'au pont et je regarde les reflets sur les vitres. La ville entière semble écouter ce concert improvisé.
Dans mon sac, un carnet bleu attend depuis des semaines. Je note les paroles avant que la pluie ne tombe.
Le refrain revient. Cette fois, la foule chante aussi. Un chien se couche au pied de la scène.
Quand les dernières notes disparaissent, les musiciens rangent leurs instruments et traversent la place.
Ils reviendront demain avec de nouvelles chansons. Le soleil perce les nuages et la rue retrouve son calme.
Je continue ma route vers la gare, en fredonnant la mélodie. Les rails brillent déjà dans la lumière du matin.
Mon train arrive avec quelques minutes de retard. Dans le wagon, les conversations se mêlent au bruit des roues.
Je relis mon carnet pendant que défilent les champs. Les mots prennent forme, phrase après phrase.
Au prochain arrêt, je rejoindrai les amis qui m'attendent devant la boulangerie. Ensemble, nous irons nous promener près du lac.
Le soir, chacun proposera une nouvelle fin à cette chanson. Laquelle allons-nous choisir ? Personne ne le sait encore."""
SPEECH = [
    ("france", "fr+m3", "fr", "Après la pluie, le soleil revient sur la place. Les enfants jouent dans le jardin."),
    ("belgique", "fr-be+m3", "fr", "Après la pluie, le soleil revient sur la place. Les enfants jouent dans le jardin."),
    ("suisse", "fr-ch+m3", "fr", "Après la pluie, le soleil revient sur la place. Les enfants jouent dans le jardin."),
    ("fr_aigu", "fr+f3", "fr", "Le train arrive dans cinq minutes. Nous avons le temps de prendre un café."),
    ("ecosse", "en-gb-scotland+m3", "en", "The river runs through the city. We can see the lights from the old bridge."),
    ("usa", "en-us+m3", "en", "The river runs through the city. We can see the lights from the old bridge."),
    ("espagne", "es+f3", "es", "El tren llega en cinco minutos. Tenemos tiempo para tomar un café."),
]


def synth():
    import espeakng_loader as ng
    lib = ng.load_library()
    if not lib or lib.espeak_Initialize(2, 0, ng.get_data_path().encode(), 0) != RATE:
        raise RuntimeError("eSpeak NG 22.05 kHz requis")
    # F3 adds breath noise using the library PRNG. Pin the original run.
    lib.espeak_ng_SetRandSeed(ct.c_long(1798283440))
    chunks, words = [], []

    class Event(ct.Structure):
        # espeak_EVENT as defined in the eSpeak NG public API.
        _fields_ = [("type",ct.c_int), ("identifier",ct.c_uint), ("text_position",ct.c_int),
                    ("length",ct.c_int), ("audio_position",ct.c_int), ("sample",ct.c_int),
                    ("user_data",ct.c_void_p), ("id",ct.c_void_p)]

    @ct.CFUNCTYPE(ct.c_int, ct.POINTER(ct.c_short), ct.c_int, ct.POINTER(Event))
    def accept(samples, n, events):
        if samples and n:
            chunks.append(ct.string_at(samples, 2*n))
        k=0
        while events and events[k].type:
            if events[k].type==1:
                words.append((events[k].text_position,events[k].sample))
            k+=1
        return 0

    lib.espeak_SetSynthCallback(accept)

    def say(voice, text):
        words.clear()
        chunks.clear()
        if lib.espeak_SetVoiceByName(voice.encode()) or lib.espeak_SetParameter(1, 142, 0):
            raise ValueError(voice)
        data = text.encode()
        if lib.espeak_Synth(data, len(data)+1, 0, 1, 0, 1, None, None) or lib.espeak_Synchronize():
            raise RuntimeError("Échec de la synthèse")
        return np.frombuffer(b"".join(chunks), dtype=np.int16).astype(float)/32768

    say.words = words
    say.callback = accept  # Keep the C callback alive
    return say


def rms(x):
    return float(np.mean(x*x)**.5)


def read(path):
    rate, x = wavfile.read(path)
    if x.dtype != np.int16:
        raise ValueError("PCM 16 bits attendu")
    x = x.astype(float)/32768
    if rate != RATE:
        x = signal.resample_poly(x, RATE, rate)
    return x.mean(axis=1) if x.ndim > 1 else x


def accompaniment(n, electro):
    """Two original stereo test beds. No sampled instruments or reference voices."""
    rng = np.random.default_rng(42)
    t = np.arange(n)/RATE
    step = .4 if electro else .625
    phase = t % step
    idx = np.floor(t/step).astype(int)
    root = np.array([146.83, 110, 130.81, 98])[(idx//4)%4]
    beat = np.sin(2*np.pi*(56*phase+2*(1-np.exp(-65*phase))))*np.exp(-22*phase)
    noise = rng.normal(size=n)
    hiss = np.diff(noise, prepend=0)*np.exp(-47*(t%(step/2)))*.07
    snare = .21*noise*np.exp(-19*phase)*(idx%2)
    bass = np.sin(np.pi*root*phase)*np.exp(-5*phase)
    band = []
    for side in (-1, 1):
        layer = .68*beat + snare + hiss + .32*bass
        for j, k in enumerate([1, 1.26, 1.5, 2]):
            f = root*k*(1+side*.002*(j+1))
            chord = np.sin(2*np.pi*f*phase)
            if electro:
                chord = .65*chord + .35*signal.sawtooth(2*np.pi*f*phase)
            layer += .17*chord*np.exp(-(3 if electro else 6)*phase)*np.minimum(1, 130*phase)
        band.append(layer)
    return np.column_stack(band)


def prepare(work, kokoro=None):
    say = synth()
    cases, assets = [], {}
    methods = ["quick", "clone"]

    def save(name, x):
        path = work/(name+".wav")
        wavfile.write(path, RATE, np.round(np.clip(x, -.999, .999)*32767).astype(np.int16))
        assets[name] = hashlib.sha256(path.read_bytes()).hexdigest()
        return name

    def add(key, sample, target, methods=methods, text="", lang="fr", source=None):
        cases.append(dict(key=key, source=source or key, target=target, methods=methods, text=text, lang=lang))
        if sample is not None:
            save(key, sample)

    repeated = NARRATIVE + " " + NARRATIVE
    low = say("fr+m3", repeated)
    # The 90-second sweep contains part of the opening word of the repeat.
    # Crop only for ASR, at eSpeak NG's first sample of that word.
    boundary = next(sample for position,sample in say.words if position>len(NARRATIVE))
    high = say("fr+f3", repeated)
    assert min(len(low), len(high)) >= 90*RATE
    target_sentence = "Les collines au loin disparaissent derrière une fine brume grise. Nous reviendrons ici samedi matin."
    save("cible_aigue", say("fr+f3", target_sentence)[:5*RATE])
    save("cible_grave", say("fr+m3", target_sentence)[:5*RATE])
    for d in DURATIONS:
        add("duree_"+str(d), low[:d*RATE], "cible_aigue")
        if d==90 and 0<boundary<=d*RATE:
            cases[-1].update(text=NARRATIVE,asr_end_sample=boundary)
    add("texte_long", say("fr+m3", NARRATIVE), "cible_aigue", ["quick"], text=NARRATIVE)
    for key, name, lang, text in SPEECH:
        x = say(name, text)
        add(key, x, "cible_grave" if "+f" in name else "cible_aigue",
            methods + (["fit"] if key in {"france", "fr_aigu"} else []), text, lang)
        if key == "france":
            white = np.random.default_rng(7).normal(size=len(x))
            noisy = x+white*rms(x)/rms(white)*10**(-10/20)
            add("bruit", noisy, "cible_aigue", methods+["fit"], text)
            telephone = signal.sosfilt(signal.butter(5, [300,3400], "bandpass", fs=RATE, output="sos"), x)
            telephone = signal.resample_poly(signal.resample_poly(telephone, 8000, RATE), RATE, 8000)
            add("bande_telephone", telephone[:len(x)], "cible_aigue", methods, text)
    for d in DURATIONS:
        target = save("ref_"+str(d), high[:d*RATE])
        add("reference_"+str(d), None, target, source="france")
    for key in ("soprano", "alto"):
        # Non-commercial evaluation only. Never use a choir singer as target.
        x = read(ROOT/"exemples"/"chant"/(key+".wav"))
        add(key, x, "cible_aigue", methods+["fit"])
        for electro in (False, True):
            bed = accompaniment(len(x), electro)
            mix = x[:, None]+bed*rms(x)/rms(bed)
            mix *= .83/np.max(np.abs(mix))
            case = key+("_electro" if electro else "_pop")
            save(case, mix)
            cases.append(dict(key=case, source=case, target="cible_aigue", methods=["split", "quick", "clone"],
                              text="", clean=key, lang="la"))
    if kokoro:
        add("kokoro_fr", read(kokoro/"1.wav"), "kokoro_en", text="Les enfants jouent dans le jardin pendant que la pluie commence à tomber.")
        add("kokoro_en", read(kokoro/"2.wav"), "kokoro_fr", text="The train leaves the station just before eight in the morning.", lang="en")
    (work/"manifest.json").write_text(json.dumps(dict(cases=cases, hashes=assets), indent=2, ensure_ascii=False))
    print(len(cases), "conditions", sum(len(c["methods"]) for c in cases), "rendus")


def normalize(text):
    return re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", text).casefold())


def levenshtein(a, b):
    row = list(range(len(b)+1))
    for i, x in enumerate(a, 1):
        next_row = [i]
        for j, y in enumerate(b, 1):
            next_row.append(min(row[j]+1, next_row[-1]+1, row[j-1]+int(x != y)))
        row = next_row
    return row[-1]


def errors(reference, prediction):
    a, b = normalize(reference), normalize(prediction)
    ca, cb = "".join(a), "".join(b)
    word, char = levenshtein(a,b), levenshtein(ca,cb)
    return dict(mots=len(a), erreurs_mots=word, wer_pct=100*word/len(a),
                caracteres=len(ca), erreurs_car=char, cer_pct=100*char/len(ca))


def si_sdr(estimate, truth):
    estimate, truth = estimate-estimate.mean(), truth-truth.mean()
    aligned = truth*(truth@estimate)/(truth@truth)
    diff = estimate-aligned
    return 10*np.log10((aligned@aligned)/(diff@diff))


def contour(samples, floor):
    import parselmouth
    tracker = parselmouth.Sound(samples, sampling_frequency=RATE).to_pitch_ac(
        time_step=.01, pitch_floor=floor, pitch_ceiling=1000)
    return tracker.selected_array["frequency"]


def prosody(before, after, floor=60):
    n = min(len(before), len(after))
    a, b = contour(before[:n], floor), contour(after[:n], floor)
    mask = (a>0)&(b>0)
    cents = np.abs(1200*np.log2(a[mask]/b[mask]))
    # Frame RMS envelopes at 100 Hz, 220.5 samples/frame.
    edges = np.round(np.arange(0,n+1,RATE/100)).astype(int)
    def envelope(x):
        power = np.diff(np.r_[0,np.cumsum(x[:n]**2)][edges])/np.diff(edges)
        z = np.sqrt(np.maximum(power,0))
        return (z-z.mean())/(z.std()+1e-12)
    ae, be = envelope(before), envelope(after)
    cross = signal.correlate(be,ae,mode="full")/len(ae)
    mid = len(ae)-1
    lag = int(np.argmax(cross[mid-20:mid+21]))-20
    # Local rises of the RMS envelope are event proxies, not annotated syllables.
    def attacks(z):
        rises = np.maximum(0, z[2:]-z[:-2])
        return signal.find_peaks(rises, prominence=.65, distance=8)[0]

    src, dst = attacks(ae), attacks(be)
    i = j = matches = 0
    while i < len(src) and j < len(dst):
        offset = dst[j]-src[i]
        if abs(offset)<=5:
            matches += 1
            i += 1
            j += 1
        elif offset<0:
            j += 1
        else:
            i += 1
    count = len(src)+len(dst)
    return dict(delta_echantillons=len(after)-len(before), retard_ms=lag*10,
                attaques_source=len(src), attaques_sortie=len(dst), attaques_appariees=matches,
                f1_attaques_50ms=2*matches/count if count else None,
                correlation_rms=cross[mid], f0_source_hz=np.median(a[a>0]) if np.any(a) else None,
                f0_sortie_hz=np.median(b[b>0]) if np.any(b) else None,
                trames_voisees=int((a>0).sum()), trames_communes=int(mask.sum()),
                couverture_pct=100*mask.sum()/(a>0).sum() if np.any(a) else None,
                desaccord_voisement_pct=100*((a>0)!=(b>0)).mean(),
                med_abs_cents=np.median(cents) if len(cents) else None,
                p90_abs_cents=np.percentile(cents,90) if len(cents) else None,
                justesse_50c_pct=100*(cents<=50).mean() if len(cents) else None)


def write_csv(path, rows):
    if not rows:
        return
    with path.open("w",encoding="utf-8-sig",newline="") as stream:
        writer=csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        for row in rows:
            writer.writerow({k:round(v,5) if isinstance(v,(float,np.floating)) else v for k,v in row.items()})


def score(work, report):
    report.mkdir(exist_ok=True, parents=True)
    manifest=json.loads((work/"manifest.json").read_text())
    def indexed(name):
        p=work/(name+".jsonl")
        records=[json.loads(line) for line in p.read_text().splitlines()] if p.exists() else []
        keyed={(row["key"],row["method"]):row for row in records}
        if len(keyed)!=len(records):
            raise ValueError(f"{name} contient des doublons")
        return keyed
    timing, metrics=indexed("runtime"), indexed("metrics")
    native=work/"native-asr.jsonl"
    recognised={row["name"]:row for row in map(json.loads,native.read_text().splitlines())} if native.exists() else {}
    results, transcriptions, ui, separations, pending = [],[],[],[],[]
    sensitivity=[]
    def audio(name, expected_hash=None):
        path=work/(name+".wav")
        if expected_hash is None:
            expected_hash=manifest["hashes"].get(name)
        if expected_hash and hashlib.sha256(path.read_bytes()).hexdigest()!=expected_hash:
            raise ValueError("Échantillon modifié "+name)
        return read(path)

    def transcript(c, method, prediction, destination=ui, limit=None):
        original=c["text"]
        destination.append(dict(cas=c["key"], methode=method, langue=c["lang"], limite_tokens=limit,
            **errors(original,prediction), attendu=" ".join(original.split()), reconnu=prediction))

    for c in manifest["cases"]:
        key, reference=c["key"],c["target"]
        clean=audio(c.get("clean", c["source"]))
        original=audio(c["source"]) if "clean" in c else clean
        reference_length=len(audio(reference))/RATE
        transcribed=False
        if c["text"]:
            for name,method in [(c["source"],"source")]+[(key+"-"+method,method) for method in c["methods"]]:
                if name in recognised:
                    item=recognised[name]
                    transcript(c,method,item["text"],transcriptions,int(item["token_limit"]))
                else:
                    pending.append("ASR "+name)
        for method in c["methods"]:
            item=(key,method)
            if item not in timing:
                pending.append(key+"-"+method)
                continue
            row=timing[item]
            y=audio(row["out"], row["sha256"])
            seconds=len(original)/RATE
            memory=row.get("stat")=="rendererRSS"
            elapsed=dict(temps_s=row["ms"]/1000, rtf=row["ms"]/1000/seconds,
                         rss_avant_mio=row["baseline"] if memory else None,
                         rss_pic_mio=row["peak"] if memory else None)
            if key.startswith(("soprano","alto")):
                sensitivity.append(dict(cas=key,methode=method,plancher_hz=150,**prosody(clean,y,150)))
            if method=="split":
                pre, post=si_sdr(original, clean), si_sdr(y, clean)
                separations.append(dict(cas=key, duree_s=seconds, **elapsed,
                                        si_sdr_entree_db=pre, si_sdr_sortie_db=post,
                                        gain_db=post-pre, **prosody(clean,y)))
                continue
            m=metrics.get(item,{})
            if not m:
                pending.append(key+"-"+method+" (similarité / transcription)")
            if c["text"] and "outputText" in m:
                if not transcribed:
                    transcript(c,"source",m["sourceText"])
                    transcribed=True
                transcript(c,method,m["outputText"])
            # For the musical cases pitch is always compared with the
            # original clean microphone signal, not with the separated stem.
            results.append(dict(cas=key, methode=method, source=row["source"], cible=reference,
                                duree_s=seconds, reference_s=reference_length, **elapsed,
                                **prosody(clean,y), cos_source_cible=m.get("before"),
                                cos_sortie_cible=m.get("after"), cos_sortie_source=m.get("retained"),
                                choix_calibration=row.get("fit")))
    write_csv(report/"mesures.csv",results)
    write_csv(report/"sensibilite_chant.csv",sensitivity)
    write_csv(report/"separation.csv",separations)
    write_csv(report/"transcriptions.csv",transcriptions)
    write_csv(report/"transcriptions_interface.csv",ui)
    write_csv(report/"entrees.csv",[dict(fichier=name+".wav",sha256=checksum) for name,checksum in manifest["hashes"].items()])
    environment=json.loads((work/"runtime.json").read_text())
    import platform
    from importlib.metadata import version
    environment["Python"]=platform.python_version()
    environment["paquets"]={name:version(name) for name in ["scipy","numpy","espeakng-loader","praat-parselmouth"]}
    if (work/"native-version.txt").exists():
        environment["paquets"]["onnxruntime"]=(work/"native-version.txt").read_text().strip()
    (report/"environnement.json").write_text(json.dumps(environment,ensure_ascii=False,indent=2)+"\n")
    print(len(results),"conversions",len(separations),"séparations",len(transcriptions),"transcriptions")
    if pending:
        print("Mesures manquantes",*pending)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step", choices=("prepare","score"))
    parser.add_argument("work", type=Path)
    parser.add_argument("report", type=Path, nargs="?")
    parser.add_argument("--kokoro", type=Path, help="Dossier contenant les voix tests 1.wav et 2.wav")
    args = parser.parse_args()
    if ROOT==args.work.resolve() or ROOT in args.work.resolve().parents:
        parser.error("Dossier privé hors du dépôt requis")
    args.work.mkdir(exist_ok=True, parents=True)
    if args.step == "prepare":
        if any(args.work.iterdir()):
            parser.error("La préparation nécessite un nouveau dossier vide")
        prepare(args.work,args.kokoro)
    else:
        if not args.report:
            parser.error("Répertoire de rapport requis")
        score(args.work, args.report)
