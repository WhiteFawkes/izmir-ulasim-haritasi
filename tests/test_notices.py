# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import unittest
from datetime import datetime, timezone
from tools.update_notices import snapshot


class BulletinTest(unittest.TestCase):
    modified = datetime(2026, 12, 29, 10, 30, tzinfo=timezone.utc)
    header = 'HAT_NO;BASLIK;BASLAMA_TARIHI;BITIS_TARIHI\r\n'
    row = '446;"İlkevler;  geçici durak";2026-12-30 11:11:00;2026-12-31 00:00:00\r\n'

    def test_normalizes_izmir_timestamps_and_removes_duplicates(self):
        result = snapshot((self.header + self.row * 2).encode('utf-8-sig'), self.modified)
        self.assertEqual(len(result['items']), 1)
        number, title, start, end = result['items'][0]
        self.assertEqual((number, title), ('446', 'İlkevler; geçici durak'))
        self.assertEqual(datetime.fromtimestamp(start/1000, timezone.utc).isoformat(), '2026-12-30T08:11:00+00:00')
        self.assertEqual(datetime.fromtimestamp(end/1000, timezone.utc).isoformat(), '2026-12-30T21:00:00+00:00')
        self.assertEqual(result['updated'], self.modified.timestamp()*1000)

    def test_rejects_incomplete_invalid_and_reversed_data(self):
        for text in ('<html>', self.header, self.header + '446;eksik',
                     self.header + self.row.replace('446', 'invalid'),
                     self.header + self.row.replace('2026-12-31', '2026-12-29')):
            with self.subTest(text=text), self.assertRaises(ValueError):
                snapshot(text.encode(), self.modified)
