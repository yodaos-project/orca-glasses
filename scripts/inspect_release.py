"""Check only the release archive. Never open camera, device, or host data."""
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile


def verify(condition, what):
    if not condition:
        raise SystemExit("Release check failed: " + what)


bundle = Path("dist/orca-glasses.aix")
with ZipFile(bundle) as archive:
    expected = {"AGENTS.md", "META-INF/aix/manifest.json", "VERSION", "app.js", "app.json", "pages/home.ink"}
    verify(set(archive.namelist()) == expected and len(archive.namelist()) == len(expected), "unexpected files")
    app = json.loads(archive.read("app.json"))
    verify(app["pages"] == ["pages/home"] and set(app["permissions"]) == {"CAMERA", "INTERNET", "RECORD_AUDIO"}, "manifest")
    page = archive.read("pages/home.ink")
    verify(page == Path("dist/orca-glasses.ink").read_bytes(), "page mismatch")
    for file in expected:
        data = archive.read(file)
        verify(not re.search(rb'OGHUD-|127\.0\.0\.1|qrcode-generator|console\.|localStorage|Math\.random|'
                             rb'orca://pair\?code=[\w-]+|[a-f0-9]{48,128}\b(?=["\x27])' if file.endswith(".ink")
                             else rb'orca://pair\?code=[\w-]+', data), "forbidden release strings")
    for required in (b"BarcodeDetector", b"grabFrame", b"createObjectURL", b"revokeObjectURL",
                     b"Gyroscope", b"createCameraContext", b'takePhoto({mode:"wide",quality:"high",enableSystemPreview:false})',
                     b"<video", b"<canvas", b"getRandomValues", b"e2ee_authenticated",
                     b"runtime.clientCapabilities.update", b"status.get", b"bots.list",
                     b"agent-session.structured.v1", b"SpeechRecognition", b"zh-CN", b"onVoiceWakeup", "乐奇".encode(),
                     b"bots.chatTree", b"agentSession.history", b'<streamdown', b'content="{{markdown}}"',
                     b"agentSession.send", b"agentSession.sendRecorded", b"Orca Glasses contributors",
                     b"Lovecast Inc.", b"Paul Miller"):
        verify(required in page, "missing production code or notices")
    for forbidden in (b"bots.chat.open", b"bots.chats.seen", b"agentSession.create",
                      b"agentSession.ensure", b"agentSession.respondTo", b"SIMHUD", b"demo-session",
                      b"MediaRecorder", b"toDataURL", b"convertToBlob", b"saveImageToPhotosAlbum",
                      b"image-ref", b"[Image]", b"attachment-ref"):
        verify(forbidden not in page, "test path or disallowed RPC")
    verify(page.count(b"takePhoto(") == 1, "only the explicit wide scan may request a still")
    print("Release checks passed. Six entries. One identical page. Camera, microphone and network only.")
    print("SHA256", hashlib.sha256(bundle.read_bytes()).hexdigest())
