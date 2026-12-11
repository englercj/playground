import {execFileSync} from 'node:child_process';
import {verifyRelease} from './artifacts.mjs';

const commit = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
await verifyRelease('release', commit);
console.log('Verified release ' + commit);
