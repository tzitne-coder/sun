const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

// ==================== CẤU HÌNH ====================
const TOKEN = "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJnZW5kZXIiOjAsImNhblZpZXdTdGF0IjpmYWxzZSwiZGlzcGxheU5hbWUiOiJjY3Y4Xzk4bSIsImJvdCI6MCwiaXNNZXJjaGFudCI6ZmFsc2UsInZlcmlmaWVkQmFua0FjY291bnQiOmZhbHNlLCJwbGF5RXZlbnRMb2JieSI6ZmFsc2UsImN1c3RvbWVySWQiOjM5MTUzMzg0NiwiYWZmSWQiOiJvcmdhbmljX3N1bi53aW4iLCJiYW5uZWQiOmZhbHNlLCJicmFuZCI6InN1bi53aW4iLCJlbWFpbCI6IiIsInRpbWVzdGFtcCI6MTc5NTgwMzkxMzU0NCwibG9ja0dhbWVzIjpbXSwiYW1vdW50IjowLCJsb2NrQ2hhdCI6ZmFsc2UsInBob25lVmVyaWZpZWQiOmZhbHNlLCJpcEFkZHJlc3MiOiIyNDAyOjgwMDo2MTEzOjQyOWM6MzQxNTo1NmY6YzhiNDo1ZjJmIiwibXV0ZSI6ZmFsc2UsImF2YXRhciI6Imh0dHBzOi8vaW1hZ2VzLnN3aW5zaG9wLm5ldC9pbWFnZXMvYXZhdGFyL2F2YXRhcl8wMy5wbmciLCJwbGF0Zm9ybUlkIjo1LCJ1c2VySWQiOiIxYmQ3MWRhNi04ZmQyLTQzNWEtOTllZi0yZGQyM2FhOTQ0NWUiLCJlbWFpbFZlcmlmaWVkIjpudWxsLCJyZWdUaW1lIjoxNzk1Nzk2ODQyMTQ1LCJwaG9uZSI6IiIsImRlcG9zaXQiOnRydWUsInVzZXJuYW1lIjoiU0NfdHVhbjA4MDIifQ.E51dTc-ddgV2cml5iRiufRFLlYUZhs_wr-0APGILZKs";
const WS_URL = `wss://websocket.azhkthg1.net/wsbinary?token=${TOKEN}`;
const WS_HEADERS = {
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1",
    "Origin": "https://web.sunwin.lotto",
    "Accept-Language": "vi-VN,vi;q=0.9",
    "Cookie": "_vid_t=RUs4+mX/tEiCrQYYH2e5NaZcD77r7du/6gRmM9rOxM+7xQQdo1r1LSMNItDK5byYF5BZhQIWIUiiDPoylxBS+JyVaiq6iU+pcO1GOXc="
};

const DATA_FILE = "history_ngtuan.json";
const STATS_FILE = "stats_ngtuan.json";
const MODEL_WEIGHTS_FILE = "model_weights.json";

// ==================== BIẾN LƯU TRỮ ====================
let history = [];
let stats = { total: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0 };
let lastPrediction = null;
let currentSessionId = null;

// ==================== LOAD DỮ LIỆU CŨ ====================
if (fs.existsSync(DATA_FILE)) {
    try {
        const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        history = data.history || [];
        stats = data.stats || stats;
        console.log(`[📂] Đã tải ${history.length} phiên từ file.`);
    } catch (e) { console.log("[❌] Lỗi đọc file history."); }
}

function saveData() {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ history, stats }, null, 2));
    fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2));
}

// ==================== THUẬT TOÁN PHÂN TÍCH CẦU ====================
function analyzeCau() {
    if (history.length < 5) return { pred: "TAI", conf: 50, reason: "Chưa đủ data" };
    
    const results = history.map(h => h.ket_qua);
    const last = results[results.length - 1];
    const streak = getStreak(results);
    
    // 1. Bắt bệt
    if (streak >= 4) {
        return { pred: last === "TAI" ? "XIU" : "TAI", conf: 75, reason: `Bẻ bệt ${streak} tay` };
    }
    
    // 2. Bắt cầu 1-1
    const last4 = results.slice(-4);
    if (last4[0] !== last4[1] && last4[1] !== last4[2] && last4[2] !== last4[3]) {
        return { pred: last === "TAI" ? "XIU" : "TAI", conf: 68, reason: "Cầu 1-1" };
    }
    
    // 3. Mặc định theo xu hướng
    return { pred: last, conf: 55, reason: "Theo xu hướng" };
}

function getStreak(arr) {
    let s = 1;
    for (let i = arr.length - 2; i >= 0; i--) {
        if (arr[i] === arr[arr.length - 1]) s++;
        else break;
    }
    return s;
}

// ==================== KHỞI TẠO WEBSOCKET ====================
let ws = null;

function connect() {
    console.log("[*] Đang kết nối WebSocket tới Sunwin...");
    ws = new WebSocket(WS_URL, { headers: WS_HEADERS });

    ws.on('open', () => {
        console.log("[✅] Kết nối thành công. Đang chờ dữ liệu...");
    });

    ws.on('message', (msg) => {
        try {
            const data = JSON.parse(msg);
            if (data && data.cmd === 1003 && data.d1) {
                const d1 = data.d1, d2 = data.d2, d3 = data.d3;
                const tong = d1 + d2 + d3;
                const ket_qua = tong >= 11 ? "TAI" : "XIU";
                const phien = data.sid || Date.now();

                // 1. Kiểm tra dự đoán cũ
                if (lastPrediction) {
                    const isCorrect = (lastPrediction.pred === ket_qua);
                    stats.total++;
                    if (isCorrect) {
                        stats.correct++;
                        stats.streak++;
                        if (stats.streak > stats.bestStreak) stats.bestStreak = stats.streak;
                    } else {
                        stats.wrong++;
                        stats.streak = 0;
                    }
                    console.log(`\n🔍 [KIỂM TRA] Phiên ${phien}: Dự đoán ${lastPrediction.pred} | Thực tế ${ket_qua} -> ${isCorrect ? "✅ ĐÚNG" : "❌ SAI"}`);
                }

                // 2. Lưu lịch sử
                history.push({ phien, d1, d2, d3, tong, ket_qua });
                if (history.length > 1000) history.shift();

                // 3. Dự đoán phiên tiếp theo
                const prediction = analyzeCau();
                lastPrediction = prediction;
                
                console.log(`🎲 Phiên ${phien}: ${d1}-${d2}-${d3} = ${tong} (${ket_qua})`);
                console.log(`🔮 Dự đoán phiên tới: ${prediction.pred} (${prediction.conf}%) - ${prediction.reason}`);
                console.log(`📊 Thống kê: ${stats.correct}/${stats.total} (${((stats.correct/Math.max(stats.total,1))*100).toFixed(1)}%)`);
                
                saveData();
            }
        } catch (e) {
            // Bỏ qua lỗi parse
        }
    });

    ws.on('close', () => {
        console.log("[-] Mất kết nối. Thử lại sau 5s...");
        setTimeout(connect, 5000);
    });

    ws.on('error', (err) => {
        console.log("[❌] Lỗi WebSocket:", err.message);
        ws.close();
    });
}

// ==================== KHỞI CHẠY ====================
connect();