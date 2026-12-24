"""Repack the two small LBP cascades for the offline viewer (standard library only)."""
import json
from pathlib import Path
import xml.etree.ElementTree as ET
from urllib.request import urlopen

opencv = "https://raw.githubusercontent.com/opencv/opencv/3.4/"
nagadomi = "https://raw.githubusercontent.com/nagadomi/lbpcascade_animeface/master/"
def read(url):
    with urlopen(url, timeout=30) as f:
        return f.read().decode().replace("\r\n","\n")
def pack(xml):
    c = ET.fromstring(xml).find("cascade")
    assert c.findtext("width")==c.findtext("height")=="24"
    assert c.findtext("featureType")=="LBP" and c.findtext("stageParams/maxDepth")=="1"
    rects = [list(map(int,node.findtext("rect").split())) for node in c.find("features")]
    stages = []
    for st in c.find("stages"):
        rows = [float(st.findtext("stageThreshold"))]
        for wc in st.find("weakClassifiers"):
            node = list(map(int,wc.findtext("internalNodes").split()))
            assert len(node)==11 and node[:2]==[0,-1]
            rows.append(rects[node[2]]+node[3:]+list(map(float,wc.findtext("leafValues").split())))
        stages.append(rows)
    return stages

a = read(nagadomi+"lbpcascade_animeface.xml")
b = read(opencv+"data/lbpcascades/lbpcascade_frontalface.xml")
notice = "/* Converted to stage tables by tools/portrait-models.py.\n"+nagadomi+"lbpcascade_animeface.xml\n"
notice += a.split("<!--")[1].split("-->")[0]+"\n"+opencv+"data/lbpcascades/lbpcascade_frontalface.xml\n"+read(opencv+"LICENSE")+"\n*/\n"
tables = json.dumps([pack(b),pack(a)],separators=(",",":")).replace("], [", "],[").replace("],[", "],\n[")
(Path(__file__).resolve().parents[1]/"portrait-models.js").write_text(notice+"const HimeFaceData="+tables+";\n")
