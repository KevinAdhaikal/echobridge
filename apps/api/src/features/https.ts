import { createPrivateKey, randomBytes, X509Certificate } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { hostname, networkInterfaces } from 'node:os'
import { join } from 'node:path'

function isHost(value: string) {
  return Boolean(isIP(value)) || (value.length <= 253 &&
    value.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))
}

function openssl(executable: string, args: string[]) {
  const result = Bun.spawnSync([executable, ...args], { stdout: 'ignore', stderr: 'pipe' })
  if (result.exitCode !== 0) throw new Error('Could not create the HTTPS certificate. ' + result.stderr.toString().trim())
}

function matchesCertificate(certPath: string, keyPath: string, names: string[]) {
  try {
    const cert = new X509Certificate(readFileSync(certPath))
    return Date.parse(cert.validTo) > Date.now() + 30 * 86_400_000 &&
      cert.checkPrivateKey(createPrivateKey(readFileSync(keyPath))) &&
      names.every((name) => isIP(name) ? cert.checkIP(name) : cert.checkHost(name, { subject: 'never' }))
  } catch {
    return false
  }
}

export function configureHttps(dataDirectory: string) {
  const { HTTPS, HTTPS_HOST, HTTPS_CERT_FILE, HTTPS_KEY_FILE, NODE_ENV, HOST } = Bun.env
  if (HTTPS === 'off' || (HTTPS !== 'on' && NODE_ENV !== 'production')) return null

  const publicHost = HTTPS_HOST?.trim()
  if (publicHost && !isHost(publicHost)) throw new Error('HTTPS_HOST must be a hostname or an IP address.')
  if (HTTPS_CERT_FILE || HTTPS_KEY_FILE) {
    if (!HTTPS_CERT_FILE || !HTTPS_KEY_FILE) throw new Error('Set both HTTPS_CERT_FILE and HTTPS_KEY_FILE.')
    if (!existsSync(HTTPS_CERT_FILE) || !existsSync(HTTPS_KEY_FILE)) throw new Error('The configured HTTPS certificate or key file does not exist.')
    return { tls: { cert: Bun.file(HTTPS_CERT_FILE), key: Bun.file(HTTPS_KEY_FILE) }, publicHost }
  }

  const directory = join(dataDirectory, 'tls')
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  chmodSync(directory, 0o700)
  const caCert = join(directory, 'echobridge-ca.crt')
  const caKey = join(directory, 'echobridge-ca.key')
  const certPath = join(directory, 'server.crt')
  const keyPath = join(directory, 'server.key')
  const addresses = Object.values(networkInterfaces()).flatMap((network) =>
    (network ?? []).filter((address) => !address.internal).map((address) => address.address),
  )
  const names = [...new Set(['localhost', '127.0.0.1', '::1', hostname(), ...addresses, HOST, publicHost]
    .filter((name): name is string => Boolean(name && name !== '::' && name !== '0.0.0.0' && isHost(name))))].sort()

  if (existsSync(caCert) !== existsSync(caKey)) {
    throw new Error('The local HTTPS CA is incomplete. Restore the certificate and its key in ' + directory + '.')
  }
  if (!existsSync(caCert) || !matchesCertificate(certPath, keyPath, names)) {
    const executable = Bun.which('openssl')
    if (!executable) throw new Error('Install OpenSSL to generate local HTTPS certificates, or provide HTTPS_CERT_FILE and HTTPS_KEY_FILE.')
    const staging = mkdtempSync(join(directory, '.generate-'))
    try {
      if (!existsSync(caCert)) {
        const newCaCert = join(staging, 'ca.crt')
        const newCaKey = join(staging, 'ca.key')
        openssl(executable, [
          'req', '-x509', '-newkey', 'rsa:3072', '-nodes', '-keyout', newCaKey, '-out', newCaCert,
          '-sha256', '-days', '3650', '-subj', '/CN=EchoBridge Local CA',
          '-addext', 'basicConstraints=critical,CA:TRUE,pathlen:0',
          '-addext', 'keyUsage=critical,keyCertSign,cRLSign',
        ])
        renameSync(newCaKey, caKey)
        renameSync(newCaCert, caCert)
      }

      const csr = join(staging, 'server.csr')
      const stagedKey = join(staging, 'server.key')
      const stagedCert = join(staging, 'server.crt')
      const extensions = join(staging, 'extensions.cnf')
      openssl(executable, [
        'req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', stagedKey,
        '-out', csr, '-subj', '/CN=EchoBridge',
      ])
      const altNames = names.map((name) => (isIP(name) ? 'IP:' : 'DNS:') + name).join(',')
      writeFileSync(extensions, [
        'basicConstraints=critical,CA:FALSE', 'keyUsage=critical,digitalSignature,keyEncipherment',
        'extendedKeyUsage=serverAuth', 'subjectAltName=' + altNames,
      ].join('\n') + '\n')
      openssl(executable, [
        'x509', '-req', '-in', csr, '-CA', caCert, '-CAkey', caKey, '-set_serial', '0x' + randomBytes(16).toString('hex'),
        '-sha256', '-days', '365', '-extfile', extensions, '-out', stagedCert,
      ])
      renameSync(stagedKey, keyPath)
      renameSync(stagedCert, certPath)
    } finally {
      rmSync(staging, { recursive: true, force: true })
    }
  }

  return {
    tls: { cert: Bun.file(certPath), key: Bun.file(keyPath) },
    publicHost: publicHost ?? (HOST && isHost(HOST) && HOST !== '0.0.0.0' && HOST !== '::' ? HOST : undefined),
    caCert,
  }
}
