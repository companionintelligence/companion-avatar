"""Protocol checks using invented access units. No GPU or media files."""
import unittest
from portrait_codec import BrowserVideo


class FakeJPEG:
    def __init__(self, side):
        self.side = side

    def jpeg(self, data):
        return b'jpeg'


def make_packet(adapter, index, image):
    header = dict(index=index, side=adapter.side, pts_ms=40*index, bytes=len(image))
    return header, adapter.packet(header, image)


def idr(profile):
    return b'\x00\x00\x00\x01\x67\x64\x00' + bytes([profile]) + b'\x00\x00\x01\x68\x01\x00\x00\x01\x65\x01'


class TestPortraitAdapter(unittest.TestCase):
    def test_legacy(self):
        adapter = BrowserVideo(384, {}, FakeJPEG)
        header, image = make_packet(adapter, 0, idr(21))
        self.assertEqual(image, b'jpeg')
        self.assertEqual(header['bytes'], 4)
        self.assertNotIn('format', header)

    def test_two_profiles_and_deltas(self):
        for side, level in ((384, 21), (512, 30)):
            adapter = BrowserVideo(side, {'format': 'h264'}, None)
            frame = idr(level)
            header, output = make_packet(adapter, 0, frame)
            self.assertIs(frame, output)
            self.assertEqual(header['format'], 'h264')
            self.assertTrue(header['key'])
            delta, _ = make_packet(adapter, 1, b'\x00\x00\x01\x41\x9a')
            self.assertFalse(delta['key'])

    def test_malformed_and_missing_input(self):
        for index, data in ((0, b''), (0, b'\x00\x00\x01\x41'), (1, idr(21)),
                            (0, idr(30)), (0, b'\x00\x00\x01\x65'), (0, b'\x00\x00\x01')):
            adapter = BrowserVideo(384, {'format': 'h264'}, None)
            with self.assertRaises(ValueError):
                make_packet(adapter, index, data)


if __name__ == '__main__':
    unittest.main()
