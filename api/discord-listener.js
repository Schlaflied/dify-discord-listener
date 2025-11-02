// 这是一个 Vercel Serverless Function (Node.js) 文件。
// 文件名：api/discord-listener.js
// 作用：运行 Discord Bot，实时监听消息，并调用 Dify Agent API。

// 引入 discord.js 库，用于连接 Discord
import { Client, GatewayIntentBits } from 'discord.js';
// 引入 node-fetch，用于调用 Dify API
import fetch from 'node-fetch';

// -----------------------------------------------------
// 1. 初始化配置和环境变量 (请在 Vercel 中设置)
// -----------------------------------------------------

// Vercel 环境变量（请在 Vercel 项目设置中添加）：
const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN; // 你的 Discord Bot Token
const DIFY_API_KEY = process.env.DIFY_API_KEY;           // 你的 Dify App Key (app-开头的)
const DIFY_AGENT_URL = process.env.DIFY_AGENT_URL;       // 你的 Dify Chat API URL

// 监听的 Discord 频道 ID (请替换为你的灵感专用频道 ID)
// 示例：const TARGET_CHANNEL_ID = '123456789012345678';
const TARGET_CHANNEL_ID = process.env.TARGET_CHANNEL_ID; 

// -----------------------------------------------------
// 2. Bot 客户端初始化
// -----------------------------------------------------

// 检查是否已存在客户端实例，避免 Vercel 预热时重复创建
let client = null; 

// Vercel Serverless Function 采用 HTTP 请求触发模型，我们需要在每次请求时运行 Bot 逻辑
export default async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ message: 'Method Not Allowed' });
    }

    if (!DISCORD_BOT_TOKEN || !DIFY_API_KEY || !DIFY_AGENT_URL || !TARGET_CHANNEL_ID) {
        console.error("Missing required environment variables.");
        return res.status(500).json({ status: 'error', message: 'Missing environment variables.' });
    }

    if (client && client.isReady()) {
        // 如果 Bot 已经在线，直接返回成功，等待事件触发
        return res.status(200).json({ status: 'ready', message: 'Bot is already running and listening.' });
    }

    // -----------------------------------------------------
    // 3. 核心：创建 Bot 实例并监听事件
    // -----------------------------------------------------
    try {
        client = new Client({ 
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.MessageContent // 必须启用才能读取消息内容
            ] 
        });

        client.once('ready', () => {
            console.log(`Bot is Ready! Logged in as ${client.user.tag}`);
        });

        // 监听消息事件
        client.on('messageCreate', async (message) => {
            // 忽略 Bot 自己的消息，忽略非目标频道的、非纯文本消息
            if (message.author.bot || message.channelId !== TARGET_CHANNEL_ID || !message.content) {
                return; 
            }

            const messageContent = message.content;
            console.log(`[New Message] from ${message.author.tag}: ${messageContent}`);

            // --- 异步调用 Dify Agent API ---
            try {
                const DIFY_USER_ID = message.author.id;
                
                const difyPayload = {
                    inputs: {
                        query: messageContent,
                    },
                    query: messageContent,
                    response_mode: 'blocking', // 确保等待评估结果 (Function Call)
                    user: DIFY_USER_ID,
                };

                const response = await fetch(DIFY_AGENT_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${DIFY_API_KEY}`,
                    },
                    body: JSON.stringify(difyPayload),
                });

                if (response.ok) {
                    // 评估成功，Notion Writer (Function B) 已被 Dify 调用
                    console.log(`Dify assessment initiated for: ${messageContent.substring(0, 30)}...`);
                    // 可选：Bot 可以回复一条确认消息
                    // message.react('💡'); 
                } else {
                    const errorText = await response.text();
                    console.error('Dify API Failed:', response.status, errorText);
                }
            } catch (error) {
                console.error('Dify API Call Error:', error);
            }
        });

        // 登录 Bot
        await client.login(DISCORD_BOT_TOKEN);

        // 返回一个成功的 HTTP 响应，但 Bot 会在后台继续运行 (直到 Vercel 实例休眠)
        return res.status(200).json({ status: 'listening', message: 'Discord Bot initialized and listening.' });

    } catch (error) {
        console.error('Bot Initialization Error:', error);
        return res.status(500).json({ status: 'error', message: `Bot failed to start: ${error.message}` });
    }
}
