# Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import BadZipFile, ZipFile

from tools import refresh_feeds as feeds


def sample(**override):
    tables = dict(
        calendar='service_id,start_date,end_date,monday,tuesday,wednesday,thursday,friday,saturday,sunday\n'
                 's,20261201,20270207,1,1,1,1,1,0,0',
        calendar_dates='service_id,date,exception_type\ns,20270101,2\nholiday,20270101,1',
        routes='route_id,route_short_name,route_long_name\n1,446,Test',
        stops='stop_id,stop_name,stop_lat,stop_lon\n1,A,38,27\n2,B,38.1,27.1',
        trips='route_id,service_id,trip_id\n1,holiday,x',
        stop_times='trip_id,stop_id\nx,1\nx,2')
    raw = io.BytesIO()
    with ZipFile(raw, 'w') as archive:
        for name, body in (tables | override).items():
            archive.writestr('GtfsFiles/'+name+'.txt', body)
    return raw.getvalue()


class FeedTests(unittest.TestCase):
    def test_holiday_and_nested_gtfs(self):
        with ZipFile(io.BytesIO(sample())) as archive:
            calendar, exceptions, stops, routes, count = feeds.validate(archive)
        self.assertEqual(calendar[0]['end_date'], '20270207')
        self.assertEqual(len(exceptions), 2)
        self.assertEqual((len(stops), routes, count), (2, {'1': ('446', 'Test')}, 1))

    def test_invalid_dates_references_and_ambiguous_files(self):
        for override in [
            {'calendar_dates': 'service_id,date,exception_type\ns,20270229,1'},
            {'calendar_dates': 'service_id,date,exception_type\ns,20270101,1\ns,20270101,2'},
            {'stops': 'stop_id,stop_name,stop_lat,stop_lon\n1,A,nan,27'},
            {'trips': 'route_id,service_id,trip_id\n1,unknown,x'},
            {'stop_times': 'trip_id,stop_id\nx,999'},
            {'another/stops': 'duplicate'},
        ]:
            with self.subTest(override=override), ZipFile(io.BytesIO(sample(**override))) as archive:
                with self.assertRaises(ValueError):
                    feeds.validate(archive)

    def test_truncated_download_and_corrupt_zip_never_stage(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)/'feed.zip'
            response = io.BytesIO(sample()[:-40])
            response.headers = {'Content-Length': str(len(sample()))}
            with patch.object(feeds, 'urlopen', return_value=response):
                with self.assertRaisesRegex(ValueError, 'Incomplete'):
                    feeds.download(feeds.SOURCES['eshot'], target)
            with self.assertRaises(BadZipFile):
                feeds.check('eshot', Path(tmp)/'review', target)
            self.assertFalse((Path(tmp)/'review/changes.json').exists())

    def test_changed_archive_after_review_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder/'changes.json').write_text(json.dumps({'provider': 'eshot', 'sha256': 'invalid'}))
            (folder/'feed.zip').write_bytes(sample())
            with self.assertRaisesRegex(ValueError, 'changed after inspection'):
                feeds.stage(folder)
            self.assertFalse((folder/'candidate').exists())

    def test_report_lists_added_removed_and_moved_stops(self):
        diff = feeds.changes({'1': [38, 27], '2': [], '3': []},
                             {'1': [38, 27.1], '3': [], '4': []})
        self.assertEqual(diff, {'added': ['4'], 'removed': ['2'], 'changed': ['1']})
