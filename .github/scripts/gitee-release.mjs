import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const { TAG, GITEE_TOKEN } = process.env
if (!GITEE_TOKEN || !/^v[0-9][0-9A-Za-z.+_-]*$/.test(TAG)) throw new Error('Missing token or invalid tag')
const base = 'https://gitee.com/api/v5/repos/MisakaMisaka10124/Misaka-Blog-Framework/releases'

async function request(path, body, allowMissing = false) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + GITEE_TOKEN },
    body,
    signal: AbortSignal.timeout(120000),
  })
  if (allowMissing && response.status === 404) return null
  if (!response.ok) throw new Error('Gitee ' + path + ' HTTP ' + response.status)
  return response
}

// Gitee 未找到发行版时也可能返回 200 和 JSON null。
const lookup = await request('/tags/' + TAG, undefined, true)
const existing = await lookup?.json()
const release = existing ?? await (await request('', new URLSearchParams({
  tag_name: TAG,
  target_commitish: execFileSync('git', ['rev-list', '-1', 'refs/tags/' + TAG], { encoding: 'utf8' }).trim(),
  name: TAG,
  body: (await readFile('release-assets/notes.md', 'utf8')).trim() || 'Synced from GitHub release ' + TAG,
}))).json()
const { id, tag_name } = release
if (!Number.isInteger(id) || tag_name !== TAG) throw new Error('Unexpected Gitee release')
const path = '/' + id + '/attach_files'
const attachments = existing ? (await (await request(path)).json() ?? []) : []
if (!Array.isArray(attachments)) throw new Error('Unexpected Gitee attachment list')

for (const name of ['dist.tar.gz', 'backend.tar.gz', 'checksums-sha256.txt']) {
  const bytes = await readFile('release-assets/' + name)
  const asset = attachments.find(item => item.name === name || item.browser_download_url?.endsWith('/' + name))
  if (asset) {
    // 重试时仅跳过内容完全相同的附件，避免覆盖已经发布的文件。
    if (!Number.isInteger(asset.id)) throw new Error('Missing attachment ID for ' + name)
    const download = await request(path + '/' + asset.id + '/download')
    if (!bytes.equals(Buffer.from(await download.arrayBuffer()))) throw new Error('Gitee asset differs: ' + name)
    console.log('Verified existing ' + name)
    continue
  }
  const form = new FormData()
  form.append('file', new Blob([bytes]), name)
  const uploaded = await (await request(path, form)).json()
  if (!uploaded.id && !uploaded.browser_download_url) throw new Error('Upload failed for ' + name)
  console.log('Uploaded ' + name)
}
