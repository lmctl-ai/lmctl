#!/usr/bin/env python3
"""The install area of static-site.py, against a simulated bucket: no AWS, no network."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
sys.dont_write_bytecode = True
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('static_site', HERE / 'static-site.py')
site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(site)


def rules(root, number, body, form='v0', latest=True, **extra):
    folder = root / 'install' / form
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f'rules-{number}.dslb').write_bytes(body)
    if latest:
        record = dict(form=form, number=number, file=f'rules-{number}.dslb', sha256=hashlib.sha256(body).hexdigest(), size=len(body), **extra)
        (folder / 'latest.json').write_text(json.dumps(record) + '\n')


class Bucket:
    """Objects by key, and every call made, in order."""
    def __init__(self, objects=None):
        self.objects = dict(objects or {})
        self.calls = []
        self.denied = set()

    def aws(self, *args):
        self.calls.append(args)
        if args[0] == 'cloudfront':
            return {'Invalidation': {'Id': 'I1'}}
        operation = args[1]
        if operation == 'list-objects-v2':
            prefix = args[args.index('--prefix') + 1]
            return {'Contents': [{'Key': k} for k in self.objects if k.startswith(prefix)]}
        key = args[args.index('--key') + 1]
        if operation == 'head-object':
            data, content_type, cache = self.objects[key]
            return dict(ETag='"' + hashlib.md5(data, usedforsecurity=False).hexdigest() + '"', ContentType=content_type, CacheControl=cache)
        if operation == 'get-object':
            if key in self.denied:
                raise RuntimeError('An error occurred (AccessDenied) when calling the GetObject operation')
            Path(args[-1]).write_bytes(self.objects[key][0])
            return {}
        if operation == 'put-object':
            if '--if-none-match' in args and key in self.objects:
                raise RuntimeError('PreconditionFailed')
            data = Path(args[args.index('--body') + 1]).read_bytes()
            self.objects[key] = (data, args[args.index('--content-type') + 1], args[args.index('--cache-control') + 1])
            return {}
        raise AssertionError('unexpected AWS call: ' + str(args))

    def written(self):
        return [a[a.index('--key') + 1] for a in self.calls if a[:2] == ('s3api', 'put-object')]

    def live(self, targets):
        return {k: ((self.objects[k][0], {'content-type': self.objects[k][1], 'cache-control': self.objects[k][2]}, None)
                    if k in self.objects else (b'', {}, 'HTTP Error 404: Not Found')) for k in targets}


class InstallAreaTests(unittest.TestCase):
    def setUp(self):
        # The tests decide themselves when a run is dry: a DRY_RUN=1 of the caller
        # (DRY_RUN=1 bash scripts/deploy-install.sh) must not reach the simulated bucket.
        env = patch.dict(site.os.environ)
        env.start()
        self.addCleanup(env.stop)
        site.os.environ.pop('DRY_RUN', None)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def deploy(self, bucket, env=None):
        real = site.inventory
        with patch.object(site, 'inventory', lambda area: real(area, self.root)), patch.object(site, 'aws', bucket.aws), \
                patch.object(site, 'fetch_targets', side_effect=bucket.live), patch.object(site, 'poll_differences'), \
                patch.dict(site.os.environ, env or {}):
            site.deploy('install')

    def test_types_and_cache_headers(self):
        rules(self.root, 1, b'one')
        rules(self.root, 2, b'two')
        entries = site.inventory('install', self.root)
        self.assertEqual(sorted(entries), ['install/deploy-manifest.json', 'install/v0/latest.json', 'install/v0/rules-1.dslb', 'install/v0/rules-2.dslb'])
        self.assertEqual(entries['install/v0/latest.json']['cache_control'], site.NO_CACHE)
        self.assertEqual(entries['install/v0/latest.json']['content_type'], 'application/json; charset=utf-8')
        self.assertEqual(entries['install/v0/rules-2.dslb']['cache_control'], 'public, max-age=31536000, immutable')
        self.assertEqual(entries['install/v0/rules-2.dslb']['content_type'], 'application/octet-stream')
        self.assertEqual(entries['install/deploy-manifest.json']['cache_control'], site.NO_CACHE)

    def test_any_other_file_is_refused(self):
        for name in ('v0/rules-1.lms', 'v0/rules-1.dslb.bak', 'v0/other.json', 'v0/rules-01.dslb', 'v0/sub/rules-3.dslb', 'index.html', 'latest.json', 'v0/.hidden'):
            with self.subTest(name), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                rules(root, 1, b'one')
                extra = root / 'install' / name
                extra.parent.mkdir(parents=True, exist_ok=True)
                extra.write_bytes(b'x')
                with self.assertRaisesRegex(ValueError, 'unexpected publication file'):
                    site.inventory('install', root)

    def test_symlink_is_refused(self):
        rules(self.root, 1, b'one')
        (self.root / 'install/v0/rules-2.dslb').symlink_to(self.root / 'install/v0/rules-1.dslb')
        with self.assertRaisesRegex(ValueError, 'refusing symlink'):
            site.inventory('install', self.root)

    def test_latest_must_fit_its_rules_file(self):
        cases = {
            'missing': lambda f: (f / 'latest.json').unlink(),
            'not json': lambda f: (f / 'latest.json').write_text('{'),
            'wrong checksum': lambda f: (f / 'rules-1.dslb').write_bytes(b'eno'),
            'wrong size': lambda f: (f / 'latest.json').write_text((f / 'latest.json').read_text().replace('"size": 3', '"size": 4')),
            'names an absent file': lambda f: (f / 'latest.json').write_text((f / 'latest.json').read_text().replace('rules-1', 'rules-9')),
            'other form': lambda f: (f / 'latest.json').write_text((f / 'latest.json').read_text().replace('"v0"', '"v1"')),
            'withdrawn': lambda f: (f / 'latest.json').write_text((f / 'latest.json').read_text().replace('"size"', '"withdrawn": [1], "size"')),
        }
        for name, damage in cases.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                rules(root, 1, b'one')
                damage(root / 'install/v0')
                with self.assertRaisesRegex(ValueError, 'latest.json'):
                    site.inventory('install', root)

    def test_no_folder_publishes_nothing(self):
        bucket = Bucket()
        with self.assertRaisesRegex(ValueError, 'nothing to publish'):
            self.deploy(bucket)
        (self.root / 'install').mkdir()
        with self.assertRaisesRegex(ValueError, 'nothing to publish'):
            self.deploy(bucket)
        self.assertEqual(bucket.calls, [])

    def test_first_publication_writes_latest_after_the_rules_and_only_under_install(self):
        other = {'tools/index.html': (b't', 'text/html; charset=utf-8', site.NO_CACHE), 'installer/x': (b'i', 'text/plain', site.NO_CACHE), 'index.html': (b'h', 'text/html; charset=utf-8', site.NO_CACHE)}
        bucket = Bucket(other)
        rules(self.root, 1, b'one')
        self.deploy(bucket)
        self.assertEqual(bucket.written(), ['install/v0/rules-1.dslb', 'install/v0/latest.json', 'install/deploy-manifest.json'])
        put = next(a for a in bucket.calls if a[:2] == ('s3api', 'put-object') and 'install/v0/rules-1.dslb' in a)
        self.assertEqual(put[put.index('--if-none-match') + 1], '*')
        self.assertEqual(bucket.objects['install/v0/rules-1.dslb'], (b'one', 'application/octet-stream', 'public, max-age=31536000, immutable'))
        self.assertEqual(bucket.objects['install/v0/latest.json'][2], site.NO_CACHE)
        self.assertEqual({k: v for k, v in bucket.objects.items() if not k.startswith('install/')}, other)
        self.assertFalse(any(a[1] == 'delete-object' for a in bucket.calls))
        for call in bucket.calls:
            if '--key' in call:
                self.assertTrue(call[call.index('--key') + 1].startswith('install/'), call)
            if call[0] == 'cloudfront':
                self.assertTrue(all(p.startswith('/install/') for p in call[call.index('--paths') + 1:]), call)

    def test_second_run_writes_nothing(self):
        bucket = Bucket()
        rules(self.root, 1, b'one')
        self.deploy(bucket)
        bucket.calls.clear()
        self.deploy(bucket)
        self.assertEqual(bucket.written(), [])
        self.assertFalse(any(a[0] == 'cloudfront' for a in bucket.calls))

    def test_new_number_keeps_the_old_file_and_moves_latest_last(self):
        bucket = Bucket()
        rules(self.root, 1, b'one')
        self.deploy(bucket)
        rules(self.root, 2, b'two')
        bucket.calls.clear()
        self.deploy(bucket)
        self.assertEqual(bucket.written(), ['install/v0/rules-2.dslb', 'install/v0/latest.json', 'install/deploy-manifest.json'])
        self.assertEqual(bucket.objects['install/v0/rules-1.dslb'][0], b'one')
        self.assertEqual(json.loads(bucket.objects['install/v0/latest.json'][0])['number'], 2)

    def test_a_numbered_file_is_never_overwritten(self):
        bucket = Bucket()
        rules(self.root, 1, b'one')
        rules(self.root, 2, b'two')
        self.deploy(bucket)
        before = dict(bucket.objects)
        rules(self.root, 1, b'ONE', latest=False)
        bucket.calls.clear()
        with self.assertRaisesRegex(ValueError, 'refusing to overwrite the published install/v0/rules-1.dslb'):
            self.deploy(bucket)
        self.assertEqual(bucket.written(), [])
        self.assertEqual(bucket.objects, before)

    def test_s3_refuses_a_numbered_file_that_appeared_meanwhile(self):
        rules(self.root, 1, b'one')
        bucket = Bucket()
        listing = bucket.aws
        def late(*args):
            if args[1] == 'list-objects-v2':  # another publisher writes after our listing
                result = listing(*args)
                bucket.objects['install/v0/rules-1.dslb'] = (b'theirs', 'application/octet-stream', site.IMMUTABLE)
                return result
            return listing(*args)
        bucket.aws = late
        with self.assertRaisesRegex(RuntimeError, 'PreconditionFailed'):
            self.deploy(bucket)
        self.assertEqual(bucket.objects['install/v0/rules-1.dslb'][0], b'theirs')
        self.assertNotIn('install/v0/latest.json', bucket.objects)

    def test_a_published_file_removed_from_the_repository_stays(self):
        bucket = Bucket()
        rules(self.root, 1, b'one')
        rules(self.root, 2, b'two')
        self.deploy(bucket)
        (self.root / 'install/v0/rules-1.dslb').unlink()
        bucket.calls.clear()
        self.deploy(bucket)
        self.assertFalse(any(a[1] == 'delete-object' for a in bucket.calls))
        self.assertEqual(bucket.objects['install/v0/rules-1.dslb'][0], b'one')

    def test_take_back_republishes_only_latest(self):
        bucket = Bucket()
        rules(self.root, 1, b'one')
        rules(self.root, 2, b'two')
        self.deploy(bucket)
        rules(self.root, 1, b'one', withdrawn=[2])
        bucket.calls.clear()
        self.deploy(bucket)
        self.assertEqual(bucket.written(), ['install/v0/latest.json', 'install/deploy-manifest.json'])
        self.assertEqual(bucket.objects['install/v0/rules-2.dslb'][0], b'two')

    # The published latest.json is read first: an old checkout must not move it back.

    def published(self, *steps):
        """A bucket after these publications, each (number, body, withdrawn), from a checkout of its own."""
        bucket = Bucket()
        for number, body, withdrawn in steps:
            with tempfile.TemporaryDirectory() as tmp:
                extra = dict(withdrawn=withdrawn) if withdrawn else {}
                for n, b, _ in steps:
                    rules(Path(tmp), n, b, latest=False)
                rules(Path(tmp), number, body, **extra)
                real = site.inventory
                with patch.object(site, 'inventory', lambda area: real(area, Path(tmp))), patch.object(site, 'aws', bucket.aws), \
                        patch.object(site, 'fetch_targets', side_effect=bucket.live), patch.object(site, 'poll_differences'):
                    site.deploy('install')
        bucket.calls.clear()
        return bucket

    def refused(self, bucket, message, env=None):
        before = dict(bucket.objects)
        with self.assertRaisesRegex(ValueError, message):
            self.deploy(bucket, env)
        self.assertEqual(bucket.written(), [])
        self.assertFalse(any(a[0] == 'cloudfront' for a in bucket.calls))
        self.assertEqual(bucket.objects, before)

    def test_published_number_higher_than_ours_stops(self):
        bucket = self.published((1, b'one', None), (2, b'two', None))
        rules(self.root, 1, b'one')
        self.refused(bucket, 'has number 2, this checkout 1')

    def test_same_number_with_other_content_stops(self):
        bucket = self.published((1, b'one', None))
        rules(self.root, 1, b'ONE')
        self.refused(bucket, 'number 1 is published with other content')

    def test_a_withdrawn_number_does_not_come_back(self):
        bucket = self.published((1, b'one', None), (2, b'two', None), (3, b'three', None), (2, b'two', [3]))
        self.assertEqual(json.loads(bucket.objects['install/v0/latest.json'][0])['number'], 2)
        rules(self.root, 1, b'one', latest=False)
        rules(self.root, 2, b'two', latest=False)
        rules(self.root, 3, b'three')  # the checkout from before the take-back
        self.refused(bucket, 'number 3 was withdrawn')
        self.assertEqual(json.loads(bucket.objects['install/v0/latest.json'][0])['number'], 2)

    def test_old_checkout_that_does_not_know_the_take_back_stops(self):
        bucket = self.published((1, b'one', None), (2, b'two', None), (3, b'three', None), (2, b'two', [3]))
        rules(self.root, 2, b'two')  # same number as published, but without the withdrawn list
        self.refused(bucket, r'lists \[3\] as withdrawn, this checkout does not')
        rules(self.root, 4, b'four')  # a new number built on the old checkout
        self.refused(bucket, r'lists \[3\] as withdrawn, this checkout does not')

    def test_new_number_after_a_take_back_is_published(self):
        bucket = self.published((1, b'one', None), (2, b'two', None), (3, b'three', None), (2, b'two', [3]))
        rules(self.root, 4, b'four', withdrawn=[3])
        self.deploy(bucket)
        self.assertEqual(bucket.written(), ['install/v0/rules-4.dslb', 'install/v0/latest.json', 'install/deploy-manifest.json'])

    def test_take_back_must_name_the_published_number(self):
        bucket = self.published((1, b'one', None), (2, b'two', None), (3, b'three', None))
        rules(self.root, 1, b'one', withdrawn=[2])
        self.refused(bucket, 'has number 3, this checkout 1')
        rules(self.root, 1, b'one', withdrawn=[2, 3])
        self.deploy(bucket)
        self.assertEqual(bucket.written(), ['install/v0/latest.json', 'install/deploy-manifest.json'])

    def test_unreadable_published_latest_stops(self):
        rules(self.root, 2, b'two')
        bucket = self.published((1, b'one', None))
        bucket.denied.add('install/v0/latest.json')
        self.refused(bucket, 'install/v0/latest.json cannot be read .*AccessDenied')
        for name, body in {'not json': b'{', 'no number': b'{"sha256": "x"}', 'number as text': b'{"number": "1", "sha256": "x"}',
                           'withdrawn not a list': b'{"number": 1, "sha256": "x", "withdrawn": 3}', 'a list': b'[]'}.items():
            with self.subTest(name):
                bucket = self.published((1, b'one', None))
                bucket.objects['install/v0/latest.json'] = (body, 'application/json; charset=utf-8', site.NO_CACHE)
                self.refused(bucket, 'install/v0/latest.json cannot be read')

    def test_missing_latest_beside_published_rules_stops(self):
        bucket = self.published((1, b'one', None))
        del bucket.objects['install/v0/latest.json']
        rules(self.root, 2, b'two')
        self.refused(bucket, 'install/v0/latest.json is not published but install/v0/rules-1.dslb is, which this checkout does not have')

    def test_interrupted_first_publication_can_be_repeated(self):
        rules(self.root, 1, b'one')
        bucket = Bucket()
        writes = bucket.aws
        def interrupted(*args):
            if args[1] == 'put-object' and 'install/v0/latest.json' in args:
                raise RuntimeError('connection lost')
            return writes(*args)
        bucket.aws = interrupted
        with self.assertRaisesRegex(RuntimeError, 'connection lost'):
            self.deploy(bucket)
        self.assertEqual(sorted(bucket.objects), ['install/v0/rules-1.dslb'])
        bucket.aws = writes
        bucket.calls.clear()
        self.deploy(bucket)
        self.assertEqual(bucket.written(), ['install/v0/latest.json', 'install/deploy-manifest.json'])
        self.assertEqual(json.loads(bucket.objects['install/v0/latest.json'][0])['number'], 1)
        self.assertEqual(bucket.objects['install/v0/rules-1.dslb'][0], b'one')

    def test_foreign_numbered_file_without_latest_stops(self):
        numbered = ('application/octet-stream', site.IMMUTABLE)
        rules(self.root, 1, b'one')
        # a number this checkout does not have, beside one it has
        bucket = Bucket({'install/v0/rules-1.dslb': (b'one', *numbered), 'install/v0/rules-7.dslb': (b'seven', *numbered)})
        self.refused(bucket, 'latest.json is not published but install/v0/rules-7.dslb is, which this checkout does not have')
        # the same name with other bytes
        bucket = Bucket({'install/v0/rules-1.dslb': (b'theirs', *numbered)})
        self.refused(bucket, 'latest.json is not published but install/v0/rules-1.dslb is, with other bytes')
        # an object that is no numbered file
        bucket = Bucket({'install/v0/rules-1.dslb': (b'one', *numbered), 'install/v0/notes.txt': (b'x', 'text/plain', site.NO_CACHE)})
        self.refused(bucket, 'latest.json is not published but install/v0/notes.txt is')
        # the rules cannot be compared
        bucket = Bucket({'install/v0/rules-1.dslb': (b'one', *numbered)})
        reads = bucket.aws
        def denied(*args):
            if args[1] == 'head-object':
                raise RuntimeError('An error occurred (403) when calling the HeadObject operation: Forbidden')
            return reads(*args)
        bucket.aws = denied
        with self.assertRaisesRegex(RuntimeError, 'Forbidden'):
            self.deploy(bucket)
        self.assertEqual(sorted(bucket.objects), ['install/v0/rules-1.dslb'])

    def test_a_denied_listing_stops(self):
        rules(self.root, 1, b'one')
        bucket = Bucket()
        def denied(*args):
            raise RuntimeError('An error occurred (AccessDenied) when calling the ListObjectsV2 operation')
        bucket.aws = denied
        with self.assertRaisesRegex(RuntimeError, 'AccessDenied'):
            self.deploy(bucket)
        self.assertEqual(bucket.objects, {})

    def test_dry_run_reads_the_published_latest_too(self):
        bucket = self.published((1, b'one', None), (2, b'two', None))
        rules(self.root, 1, b'one')
        self.refused(bucket, 'has number 2, this checkout 1', {'DRY_RUN': '1'})

    def test_dry_run_writes_nothing(self):
        bucket = Bucket()
        rules(self.root, 1, b'one')
        self.deploy(bucket, {'DRY_RUN': '1'})
        self.assertEqual(bucket.objects, {})
        self.assertFalse(any(a[0] == 'cloudfront' for a in bucket.calls))

    def test_install_is_published_only_when_named(self):
        self.assertNotIn('install', site.AREAS)
        for path in ('install/v0/latest.json', 'install/v0/rules-1.dslb', 'scripts/tools/static-site.py', 'scripts/deploy-install.sh', '.github/workflows/deploy-static.yml'):
            self.assertNotIn('install', site.changed_areas([path]), path)
        with patch.object(site, 'deploy') as deploy, patch.object(sys, 'argv', ['static-site.py', 'deploy']):
            site.main()
        self.assertEqual([c.args[0] for c in deploy.call_args_list], list(site.AREAS))
        with patch.object(site, 'verify', return_value=0) as verify, patch.object(sys, 'argv', ['static-site.py', 'verify']):
            site.main()
        self.assertEqual(verify.call_args.args[0], list(site.AREAS))
        with patch.dict(site.os.environ, {'EVENT': 'workflow_dispatch', 'BEFORE': ''}), patch.object(sys, 'argv', ['static-site.py', 'changed']), patch('builtins.print') as out:
            site.main()
        self.assertNotIn('install', out.call_args.args[0].split())

    def test_other_areas_are_as_before(self):
        self.assertEqual(site.AREAS, ('tools', 'skills', 'homepage', 'lmscript', 'helloexample', 'autorun'))
        self.assertEqual(site.changed_areas(['scripts/deploy-helloexample.sh']), set(site.AREAS))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'autorun').mkdir()
            (root / 'autorun/rules-1.dslb').write_bytes(b'x')
            with self.assertRaisesRegex(ValueError, 'unexpected publication file'):
                site.inventory('autorun', root)


if __name__ == '__main__':
    unittest.main()
