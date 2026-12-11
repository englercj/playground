import {compareArtifacts} from './artifacts.mjs';

const [commit, local, ci, staging, prior, ...extra] = process.argv.slice(2);
if (!staging || extra.length) throw new Error('Usage: node scripts/release/compare.mjs <commit> <local> <ci> <staging> [prior-release]');
const {commit: verifiedCommit, fileCount, manifestSha256, migration, priorArtifact} =
    await compareArtifacts(commit, {local, ci, staging, prior});
console.log(JSON.stringify({commit: verifiedCommit, fileCount, manifestSha256, migration, priorArtifact}, null, 2));
