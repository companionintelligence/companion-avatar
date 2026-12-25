"""Per-turn adapter for a private Annex B worker and optional browser decode."""
import re

_START = re.compile(b'\x00\x00\x01')
_PROFILES = {384:b'\x64\x00\x15',512:b'\x64\x00\x1e'}


class BrowserVideo:
    """Keep the JPEG path for unmodified clients and browsers without AVC."""

    def __init__(self,side,request,jpeg_decoder):
        if side not in _PROFILES:
            raise ValueError('Invalid output size')
        self.direct = request.get('format') == 'h264'
        self.decoder = None if self.direct else jpeg_decoder(side)
        self.side = side
        self.index = 0

    def packet(self,header,data):
        if (not 0 < len(data) <= 1_048_576 or header.get('bytes') != len(data)
                or header.get('side') != self.side or header.get('index') != self.index
                or header.get('pts_ms') != 40*self.index):
            raise ValueError('Invalid video packet')
        self.index += 1
        if self.decoder is not None:
            image = self.decoder.jpeg(data)
            header['bytes'] = len(image)
            return image
        if not data.startswith((b'\x00\x00\x01',b'\x00\x00\x00\x01')):
            raise ValueError('Expected Annex B')
        kinds = set()
        for prefix in _START.finditer(data):
            i = prefix.end()
            if i >= len(data):
                raise ValueError('Empty NAL')
            kind = data[i] & 31
            if kind == 7 and data[i+1:i+4] != _PROFILES[self.side]:
                raise ValueError('Unadvertised AVC profile')
            kinds.add(kind)
        key = 5 in kinds
        if (key and not {7,8} <= kinds) or (not key and (self.index == 1 or 1 not in kinds)):
            raise ValueError('Missing parameter sets or frame')
        header.update(format='h264',key=key)
        return data
