import test from 'node:test'
import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import sharp from 'sharp'
import captcha from 'svg-captcha'

test('production API with disposable data', async t => {
  const root = await mkdtemp(join(tmpdir(), 'blog-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await cp('package.json', join(root, 'package.json'))
  await symlink(resolve('node_modules'), join(root, 'node_modules'), 'junction')
  await cp('backend', join(root, 'backend'), {
    recursive: true,
    filter: path => !path.includes('data/posts') && (!path.endsWith('.json') || path.endsWith('.example.json')),
  })
  const data = join(root, 'backend/data')
  const core = JSON.parse(await readFile(join(data, 'config/core_server_config.example.json')))
  core.server.port = 0
  core.server.host = '127.0.0.1'
  core.jwt.secret = crypto.randomUUID()
  core.admin.password = crypto.randomUUID()
  await writeFile(join(data, 'config/core_server_config.json'), JSON.stringify(core))
  for (const lang of ['zh_cn', 'en_us', 'zh_hk']) {
    await writeFile(join(data, 'langrage/site_config_' + lang + '.json'), JSON.stringify({ siteTitle: lang }))
  }

  process.env.NODE_ENV = 'production'
  process.env.ENABLE_SWAGGER = 'true'
  const { server } = createRequire(import.meta.url)(join(root, 'backend/index.ts'))
  t.after(() => server.close())
  if (!server.listening) await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  const request = (path, init) => fetch(url + path, init)
  const json = async (path, init) => {
    const response = await request(path, init)
    assert.equal(response.status, 200, path)
    return response.json()
  }

  await t.test('public cache, conditional GET and private routes', async () => {
    for (const path of ['/config', '/server-config', '/posts/index', '/tags', '/friendlinks']) {
      const res = await request('/api' + path)
      assert.equal(res.status, 200)
      assert.match(res.headers.get('cache-control'), /^public, max-age=60,/)
      const etag = res.headers.get('etag')
      assert.ok(etag)
      assert.equal((await request('/api' + path, { headers: { 'if-none-match': etag, 'cache-control': 'max-age=0' } })).status, 304)
    }
    assert.equal((await request('/api-docs/')).status, 404)
    assert.equal((await request('/api/md/render', { method: 'POST' })).status, 401)
    assert.equal((await request('/images/posts/post_index.json')).status, 404)
    assert.equal((await request('/api/missing')).status, 404)
    assert.equal((await request('/api/login', { method: 'POST' })).status, 400)
    assert.match((await request('/api/login/captcha')).headers.get('cache-control'), /no-store/)
    assert.equal((await json('/api/server-config')).jwt, undefined)
  })

  const invalid = '?lang=' + encodeURIComponent('other/../../config/core_server_config')
  assert.deepEqual(await json('/api/config' + invalid), { siteTitle: 'zh_cn' })
  assert.equal((await json('/api/config?lang=en_us&lang=zh_hk')).siteTitle, 'zh_cn')
  assert.equal((await json('/api/config?lang=en_us')).siteTitle, 'en_us')
  assert.deepEqual(await json('/api/friendlinks' + invalid), { friendLinks: [] })

  // 仅在测试进程里固定验证码，依旧走真实的一次性验证和 JWT 签发。
  t.mock.method(captcha, 'create', () => ({ text: 'abcd', data: '<svg/>' }))
  const challenge = await json('/api/login/captcha')
  const login = { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core.admin, captchaId: challenge.id, captchaText: 'abcd' }) }
  const { token } = await json('/api/login', login)
  assert.ok(token)
  assert.equal((await request('/api/login', login)).status, 400)
  const headers = { Authorization: 'Bearer ' + token }
  const write = (value, method = 'PUT') => ({
    method, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  })

  await t.test('admin configuration and cache invalidation', async () => {
    assert.equal((await json('/api/admin/config' + invalid, { headers })).siteTitle, 'zh_cn')
    await json('/api/admin/config/batch', write({ siteTitle: 'Updated' }))
    assert.equal((await json('/api/config')).siteTitle, 'Updated')
    await json('/api/admin/server-config', write({ defaults: { avatar: '/new.webp' } }))
    assert.equal((await json('/api/server-config')).defaults.avatar, '/new.webp')
    assert.equal((await request('/api/admin/server-config', write({ paths: {} }))).status, 400)
    assert.match((await request('/api/config', { headers })).headers.get('cache-control'), /no-store/)
  })

  const source = await readFile(join(data, 'images/backgrounds/night.jpg'))
  await t.test('legacy images and versioned avatar', async () => {
    const response = await request('/images/backgrounds/night.jpg.webp')
    assert.equal(response.status, 200)
    assert.ok((await response.arrayBuffer()).byteLength <= 150000)
    const body = new FormData()
    body.append('image', new Blob([source]), 'photo.jpg')
    const avatar = await json('/api/admin/upload/avatar', { method: 'POST', headers, body })
    assert.match(avatar.url, /\/\d+-\w+\.webp$/)
    const image = await request(avatar.url)
    assert.match(image.headers.get('cache-control'), /2592000/)
    const bytes = Buffer.from(await image.arrayBuffer())
    assert.ok(bytes.length <= 30000)
    assert.ok((await sharp(bytes).metadata()).width <= 256)
  })

  await t.test('preview, publish, read, edit and delete', async () => {
    const markdown = '---\ntitle: Test\ntags: [test]\n---\n# Hello\n<script>bad()</script>\n<img src="/a" onerror="bad()">'
    const { html } = await json('/api/md/render', write({ markdown }, 'POST'))
    assert.match(html, /<h1>Hello/)
    assert.doesNotMatch(html, /script|onerror/)
    const body = new FormData()
    body.append('file', new Blob([markdown]), 'article.md')
    body.append('cover', new Blob([source]), 'cover.jpg')
    const { slug, meta } = await json('/api/posts/upload', { method: 'POST', headers, body })
    assert.equal(meta.title, 'Test')
    assert.ok(meta.thumbnail)
    const thumb = await request(meta.thumbnail)
    assert.equal(thumb.status, 200)
    assert.ok((await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).width <= 800)
    const path = '/api/posts/' + slug
    assert.equal((await json('/api/posts/index')).posts.length, 1)
    assert.doesNotMatch((await json(path + '?render=1')).html, /script|onerror/)
    await json(path, write({ content: '# Updated' }))
    assert.equal((await json(path)).meta.title, 'Updated')
    await json(path, { method: 'DELETE', headers })
    assert.deepEqual((await json('/api/posts/index')).posts, [])
  })

  await t.test('password change invalidates old sessions', async () => {
    const { id } = await json('/api/login/captcha')
    await json('/api/admin/account/password', write({
      currentPassword: core.admin.password, newPassword: crypto.randomUUID(),
      captchaId: id, captchaText: 'abcd',
    }))
    assert.equal((await request('/api/admin/config', { headers })).status, 401)
  })
})
