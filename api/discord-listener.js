// 这是一个 Vercel Serverless Function (Node.js) 文件。
// 文件名：api/discord-listener.js
// 作用：接收 Discord Webhook 实时推送，并调用 Dify Agent API 启动评估。

import { json } from 'stream/consumers';
import fetch from 'node-fetch'; // Vercel/Node 18+ 原生支持 fetch，但为了兼容性，可以显式引入或确保 fetch 可用

// -----------------------------------------------------
// 1. 初始化配置 (从 Vercel 环境变量中获取)
// -----------------------------------------------------

// VERCEL 部署提示：
// 1. 设置 DIFY_API_KEY 环境变量 (你的 Dify 应用程序的 API Key)
// 2. 确保 DIFY_AGENT_URL 环境变量设置为你 Dify Agent 的 POST URL
//    - 示例: https://[YOUR_DIFY_APP_URL]/v1/chat-messages (如果使用 Chat API)

const DIFY_API_KEY = process.env.DIFY_API_KEY;
// 请将你的 Dify Agent 的 API URL 设置为这个环境变量
const DIFY_AGENT_URL = process.env.DIFY_AGENT_URL; 

// -----------------------------------------------------
// 2. 主处理函数 (Discord Webhook 接收器)
// -----------------------------------------------------
export default async function handler(req, res) {
    // Discord Webhook 总是发送 POST 请求
    if (req.method !== 'POST') {
        return res.status(405).json({ message: 'Method Not Allowed' });
    }

    if (!DIFY_API_KEY || !DIFY_AGENT_URL) {
        console.error("Dify API Key or URL is missing from environment variables.");
        return res.status(500).json({ 
            status: 'error', 
            message: 'Server configuration error: Dify environment variables not set.',
        });
    }

    try {
        const discordPayload = req.body;
        
        // --- 关键：Discord Webhook 验证 (防止滥用，可选但推荐) ---
        // 简单 Webhook 通常不需要复杂的验证，但如果是 Slash Command 或 Bot 消息，需要处理 headers。
        // 对于你使用的标准 Webhook URL，我们直接处理内容。
        
        // Discord Webhook Body 结构通常包含 content（用户消息）和 username。
        const messageContent = discordPayload.content;

        if (!messageContent) {
            // 如果 Webhook 没有内容（例如，只是一个 Embed 或系统消息），Dify 不处理
            return res.status(200).json({ status: 'ignored', message: 'No content in Discord payload.' });
        }
        
        console.log(`Received new inspiration: "${messageContent}"`);

        // --- 调用 Dify Agent API ---
        
        // 注意：这里的 user 最好是 Discord 消息的发送者 ID，用于 Dify 区分用户
        const DIFY_USER_ID = discordPayload.author?.id || "discord_user_webhook"; 
        
        const difyPayload = {
            // Dify Agent 的输入变量名。在你的 Agent 应用中，它通常是 'query' 或你自定义的 'input'
            // 确保这里使用 Dify Agent 要求的输入变量名
            inputs: {
                query: messageContent, // 或者你 Dify Agent 的实际输入变量名
                // 如果你的 Agent 只需要一个输入，可以简化为：query: messageContent
            },
            query: messageContent,
            response_mode: 'blocking', // 确保同步等待结果
            user: DIFY_USER_ID,
            // 如果你的 Dify Agent 需要特殊的会话ID，请在这里添加
        };

        const response = await fetch(DIFY_AGENT_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${DIFY_API_KEY}`,
            },
            body: JSON.stringify(difyPayload),
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error('Dify API Error:', response.status, errorText);
            return res.status(502).json({ 
                status: 'error', 
                message: 'Failed to call Dify Agent API.', 
                difyStatus: response.status 
            });
        }

        // Dify Agent 已经通过 Function B 写入了 Notion，这里只需确认流程启动成功
        // Dify 的响应可能很复杂（包含工具调用信息），我们不处理它，只返回成功状态给 Discord
        
        // 确保 Function B (Notion Writer) 会在 Dify Agent 内部被调用
        return res.status(200).json({ 
            status: 'success', 
            message: 'Dify Agent assessment triggered successfully.',
            input: messageContent
        });

    } catch (error) {
        console.error('Webhook processing error:', error);
        return res.status(500).json({ status: 'error', message: error.message });
    }
}
