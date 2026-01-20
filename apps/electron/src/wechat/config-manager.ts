import { app } from 'electron'
import * as fs from 'fs/promises'
import * as path from 'path'
import * as crypto from 'crypto'

/**
 * 微信配置接口
 */
export interface WeChatConfig {
    appId: string
    appSecret: string
}

/**
 * 加密密钥（实际项目中应该使用更安全的方式）
 */
const ENCRYPTION_KEY = 'wemd-wechat-config-key-v1'

/**
 * 配置文件路径
 */
function getConfigPath(): string {
    return path.join(app.getPath('userData'), 'wechat-config.enc')
}

/**
 * 简单的 AES 加密
 */
function encrypt(text: string): string {
    const iv = crypto.randomBytes(16)
    const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32)
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv)
    let encrypted = cipher.update(text, 'utf8', 'hex')
    encrypted += cipher.final('hex')
    return iv.toString('hex') + ':' + encrypted
}

/**
 * 简单的 AES 解密
 */
function decrypt(encrypted: string): string {
    const parts = encrypted.split(':')
    const iv = Buffer.from(parts[0], 'hex')
    const encryptedText = parts[1]
    const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32)
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv)
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8')
    decrypted += decipher.final('utf8')
    return decrypted
}

/**
 * 保存配置（加密）
 */
export async function saveConfig(config: WeChatConfig): Promise<void> {
    const json = JSON.stringify(config)
    const encrypted = encrypt(json)
    await fs.writeFile(getConfigPath(), encrypted, 'utf8')
}

/**
 * 加载配置（解密）
 */
export async function loadConfig(): Promise<WeChatConfig | null> {
    try {
        const encrypted = await fs.readFile(getConfigPath(), 'utf8')
        const decrypted = decrypt(encrypted)
        return JSON.parse(decrypted)
    } catch (error) {
        // 配置文件不存在或解析失败
        return null
    }
}

/**
 * 删除配置
 */
export async function deleteConfig(): Promise<void> {
    try {
        await fs.unlink(getConfigPath())
    } catch (error) {
        // 文件不存在，忽略错误
    }
}

/**
 * 检查配置是否存在
 */
export async function hasConfig(): Promise<boolean> {
    try {
        await fs.access(getConfigPath())
        return true
    } catch {
        return false
    }
}
