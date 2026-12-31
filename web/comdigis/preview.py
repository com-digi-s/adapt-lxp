from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import os
import re
class Preview(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        relative = Path(super().translate_path(path)).relative_to(Path.cwd())
        for base in [Path('package'), Path('live'), Path('original')]:
            if (base/relative).exists():return str(base / relative)
        return str(Path('original') / relative)
    def end_headers(self):
        immutable=re.match(r"^/lernansicht-[0-9a-f]{14}/",self.path)
        self.send_header("Cache-Control", "public, max-age=31536000, immutable" if immutable else "no-cache, must-revalidate")
        if self.path in ["/ailit/config.json?aktuell=1","/config.json?aktuell=1"]:
            self.send_header("Clear-Site-Data", '"cache"')
        super().end_headers()
    def log_request(self,code, size='-'):
        if int(code)>=400: super().log_request(code,size)
ThreadingHTTPServer(("127.0.0.1",int(os.environ.get("LXP_PREVIEW_PORT", "8799"))),Preview).serve_forever()
