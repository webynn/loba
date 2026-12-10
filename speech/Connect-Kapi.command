#!/bin/bash
set -eu
umask 077
cd "$(dirname "$0")/.."
if ! command -v railway >/dev/null || ! command -v node >/dev/null; then
  for dir in "$HOME"/.nvm/versions/node/*/bin; do
    if [ -x "$dir/railway" ] && [ -x "$dir/node" ]; then export PATH="$dir:$PATH"; break; fi
  done
fi
exec python3 -c '
import getpass,hashlib,json,shutil,subprocess,sys,urllib.request,warnings,os,re
warnings.simplefilter("error",getpass.GetPassWarning)
if not sys.stdin.isatty() or not shutil.which("railway") or not shutil.which("node"):
    sys.exit("Run in Terminal with Node and the Railway CLI signed in.")
def command(*args,value=None):
    result=subprocess.run(["railway",*args],input=value,text=True,capture_output=True)
    if result.returncode: sys.exit("Railway request failed. Check railway whoami, then retry. Verify pending changes in Railway.")
    return result.stdout
print("Checking the CongoLingo private pilot on Railway...")
projects=json.loads(command("list","--json"))
matches=[p for p in projects if p["name"]=="loba-studio" and any(v["node"]["name"]=="loba-web" for v in p["services"]["edges"])]
if len(matches)!=1: sys.exit("Cannot uniquely select the CongoLingo service.")
target=["--project",matches[0]["id"],"--service","loba-web","--environment","production"]
def pilot():
    data=json.loads(command("variable","list",*target,"--json"))
    if data.get("SPEECH_LEARNERS_ENABLED")=="true": sys.exit("Public speech is enabled. Review the service settings before proceeding.")
    return data.get("SPEECH_CALL_PILOT_SHA256")
pilot_hash=pilot()
if not pilot_hash: sys.exit("No private learner selected. Ask for the private pilot configuration.")
email=input("Confirm your CongoLingo login email > ").strip().lower()
if hashlib.sha256(("kapi-call:"+email).encode()).hexdigest()!=pilot_hash: sys.exit("This is not the selected pilot account.")
print("Use a project API key with Responses and Moderation access. A ChatGPT login is not an API key.")
writer=getpass.getpass("OpenAI project key (hidden) > ").strip()
voice=getpass.getpass("ElevenLabs key with speech generation and voice list access (hidden) > ").strip()
if not writer or not voice: sys.exit("Both keys are needed. No changes made.")
def get_voices():
    req=urllib.request.Request("https://api.elevenlabs.io/v2/voices?page_size=100",headers={"xi-api-key":voice})
    try:
        with urllib.request.urlopen(req,timeout=18) as r:
            return json.load(r).get("voices",[])
    except Exception: return []
voices=get_voices()
for i,item in enumerate(voices): print(i+1,re.sub(r"[\x00-\x1f]","",item.get("name","")))
if voices:
    n=input("Choose a voice you have commercial permission to use, or press Return for a voice ID > ").strip()
    if n and (not n.isdecimal() or not 1<=int(n)<=len(voices)): sys.exit("Invalid selection.")
else: n=""
vid=voices[int(n)-1]["voice_id"] if n else input("Authorized ElevenLabs voice ID > ").strip()
if not re.fullmatch("[a-zA-Z0-9_-]{8,64}",vid): sys.exit("Invalid voice.")
params={"KAPI_OPENAI_KEY":writer,"KAPI_ELEVEN_KEY":voice,"KAPI_VOICE_ID":vid}
print("A two-turn fictional market conversation tests writing, moderation and audio. This uses paid credits. No microphone is used.")
if input("Type TEST to run the sample > ").strip().upper()!="TEST": sys.exit("Nothing changed.")
result=subprocess.run(["node","speech/test-kapi.mjs"],env={**os.environ,**params})
if result.returncode: sys.exit("Sample failed. No Railway changes made.")
print("Target is loba-studio / production / loba-web. Saving three private settings redeploys the service. The pilot remains limited to your selected account.")
if input("Type ENABLE to continue > ").strip().upper()!="ENABLE": sys.exit("No Railway changes made.")
if pilot()!=pilot_hash: sys.exit("The pilot changed. Review Railway settings.")
for key,value in params.items():
    options=[] if key=="KAPI_VOICE_ID" else ["--skip-deploys"]
    command("variable","set",key,"--stdin",*target,*options,value=value)
print("Private settings sent. Wait for the deployment to succeed, then open Lingala > Practice > Kapi Live on the new build.")
'
