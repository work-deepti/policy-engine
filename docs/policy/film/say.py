import json,re,sys,numpy as np,soundfile as sf
from kokoro_onnx import Kokoro
import os
# Records the narration, sentence by sentence, and writes when each starts (<scene>.cues.json).
# OUT=<work folder> python say.py <scene> <scene>, with kokoro.onnx and voices.bin
# (Kokoro 1.0, from the kokoro-onnx releases) in the current folder.
F=os.path.dirname(os.path.abspath(__file__))+'/'; s=json.load(open(F+'script.json')); l=json.load(open(F+'local.json')) if os.path.exists(F+'local.json') else {}
say={x['id']:l.get(x['id'],x)['say'] for c in s['chapters'] for x in c['scenes']}
O=os.environ['OUT'].rstrip('/')+'/'; k=Kokoro('kokoro.onnx','voices.bin'); cues={}
# Words the voice gets wrong, and how they should sound.
SAY={'hˈænsɐlpˌʊɹ':'hˈʌnsəlpˌʊɹ','dʒˈɔɪniː':'dʒɔɪnˈiː'}
def sounds(x):
    x=k.tokenizer.phonemize(x,'en-us')
    for a,b in SAY.items(): x=x.replace(a,b)
    return x
for i in sys.argv[1:]:
    t=0; parts=[]; cues[i]=[]
    for sent in re.split(r'(?<=[.?!])\s+',say[i]):
        a,sr=k.create(sounds(sent),voice='af_heart',speed=0.92,lang='en-us',is_phonemes=True); a=np.trim_zeros(np.where(np.abs(a)<0.002,0,a)); d=len(a)/sr
        cues[i].append({'t':round(t,3),'d':round(d,3),'s':sent}); parts+=[a,np.zeros(int(sr*0.34))]; t+=d+0.34
    sf.write(O+i+'.wav',np.concatenate(parts),sr)
for i,c in cues.items(): json.dump(c,open(O+i+'.cues.json','w'),indent=1)
print({i:round(c[-1]['t']+c[-1]['d'],1) for i,c in cues.items()})
