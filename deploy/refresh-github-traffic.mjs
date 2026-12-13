// Local publisher for the MasterMoney repository views badge.
// Write only a dated aggregate to an independent branch, using the signed-in CLI.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const gh = fileURLToPath(new URL('../.local-tools/gh.exe', import.meta.url));
assert.equal(createHash('sha256').update(readFileSync(gh)).digest('hex'),
  '76f889ffbbae5ea459b92e11208bcf1d88a60f915655b5c39100e4033d900cf3',
  'Check the GitHub CLI version before using it');
const owner = 'kovev1983-gif';
const repo = owner + '/MasterMoney';
const branch = 'codex/traffic';
const author = {name: 'MasterMoney', email: '250872022+kovev1983-gif@users.noreply.github.com'};
const env = {...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1'};
for (const key of ['GH_TOKEN','GITHUB_TOKEN','GH_DEBUG','GH_HOST','GH_ENTERPRISE_TOKEN','GITHUB_ENTERPRISE_TOKEN']) delete env[key];

function request(endpoint, method = 'GET', data) {
  const args = ['api', '--hostname', 'github.com', '--method', method, endpoint];
  if (data) args.push('--input', '-');
  const json = execFileSync(gh, args, {
    env, windowsHide: true, encoding: 'utf8', timeout: 30000, maxBuffer: 1000000,
    stdio: ['pipe','pipe','pipe'], input: data && JSON.stringify(data),
  });
  return JSON.parse(json);
}
const api = (path, method, data) => request('repos/' + repo + '/' + path, method, data);
function read() {
  const result = api('contents/views.json?ref=' + encodeURIComponent(branch));
  assert(result.type === 'file' && result.size <= 512 && result.encoding === 'base64' &&
    /^[a-f0-9]{40}$/.test(result.sha), 'Unexpected badge file');
  return {text: Buffer.from(result.content,'base64').toString('utf8'), sha: result.sha};
}
function update() {
  const me = request('user');
  assert(me.login === owner && me.id === 250872022, 'Unexpected GitHub account');
  const meta = request('repos/' + repo);
  assert(meta.full_name === repo && meta.visibility === 'public' && meta.default_branch !== branch, 'Unexpected repository');
  const {count,views} = api('traffic/views?per=day');
  assert(Number.isSafeInteger(count) && count >= 0 && Array.isArray(views) && views.length <= 15, 'Invalid traffic result');
  const date = new Date().toISOString().slice(0,10);
  const content = JSON.stringify({
    schemaVersion: 1, label:'repo views · 14d', message:count+' · '+date, color:'236b9c',
  },null,2)+'\n';
  const message = 'Report repository views for the last 14 days as of ' + date;
  if (process.argv.includes('--init')) {
    const refs = api('git/matching-refs/heads/' + branch);
    assert(Array.isArray(refs) && !refs.some(r=>r.ref === 'refs/heads/'+branch), 'Badge branch already exists');
    const tree = api('git/trees','POST',{tree:[{path:'views.json',mode:'100644',type:'blob',content}]});
    const commit = api('git/commits','POST',{message,tree:tree.sha,parents:[],author,committer:author});
    api('git/refs','POST',{ref:'refs/heads/'+branch,sha:commit.sha});
  } else {
    const old = read();
    if (content !== old.text) {
      const prev = JSON.parse(old.text);
      assert(prev.schemaVersion === 1 && prev.label === 'repo views · 14d', 'Unrecognized file');
      assert(/^\d+ · \d{4}-\d{2}-\d{2}$/.test(prev.message) && prev.message.slice(-10) <= date,'Check date');
      api('contents/views.json','PUT',{
        branch,sha:old.sha,message,author,committer:author,content:Buffer.from(content).toString('base64')
      });
    } else {
      console.log('Already current');
    }
  }
  assert.equal(read().text, content, 'Live badge verification failed');
  console.log('Verified',repo,branch,'views.json',date,'14-day views',count);
}
try { update(); } catch (e) {
  const status = e.stderr?.match(/HTTP \d{3}/)?.[0];
  console.error('Views update failed.',e.code === 'ERR_ASSERTION' ? e.message : (status || 'Check GitHub CLI, connection and permissions.'));
  process.exitCode=1;
}
