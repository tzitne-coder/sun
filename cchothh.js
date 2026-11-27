const WebSocket = require('ws');
const express = require('express');
const cors = require('cors');
const fs = require('fs');

const app = express();
app.use(cors());

// ==================== BIẾN LƯU TRỮ ====================
let currentData = { history: [] };

// ==================== API SERVER (Cổng 3000) ====================
app.get('/api/tx', (req, res) => {
    res.json(currentData);
});

app.get('/', (req, res) => {
    res.json(currentData);
});

app.listen(3000, () => {
    console.log('[🌐] API Server đang chạy tại cổng 3000');
});

// ==================== WEBSOCKET (Lấy dữ liệu) ====================
const TOKEN = "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJnZW5kZXIiOjAsImNhblZpZXdTdGF0IjpmYWxzZSwiZGlzcGxheU5hbWUiOiJjY3Y4Xzk4bSIsImJvdCI6MCwiaXNNZXJjaGFudCI6ZmFsc2UsInZlcmlmaWVkQmFua0FjY291bnQiOmZhbHNlLCJwbGF5RXZlbnRMb2JieSI6ZmFsc2UsImN1c3RvbWVySWQiOjM5MTUzMzg0NiwiYWZmSWQiOiJvcmdhbmljX3N1bi53aW4iLCJiYW5uZWQiOmZhbHNlLCJicmFuZCI6InN1bi53aW4iLCJlbWFpbCI6IiIsInRpbWVzdGFtcCI6MTc5NTc5OTk4NTU4MiwibG9ja0dhbWVzIjpbXSwiYW1vdW50IjowLCJsb2NrQ2hhdCI6ZmFsc2UsInBob25lVmVyaWZpZWQiOmZhbHNlLCJpcEFkZHJlc3MiOiIyNDAyOjgwMDo2MTEzOjQyOWM6MzQxNTo1NmY6YzhiNDo1ZjJmIiwibXV0ZSI6ZmFsc2UsImF2YXRhciI6Imh0dHBzOi8vaW1hZ2VzLnN3aW5zaG9wLm5ldC9pbWFnZXMvYXZhdGFyL2F2YXRhcl8wMy5wbmciLCJwbGF0Zm9ybUlkIjo1LCJ1c2VySWQiOiIxYmQ3MWRhNi04ZmQyLTQzNWEtOTllZi0yZGQyM2FhOTQ0NWUiLCJlbWFpbFZlcmlmaWVkIjpudWxsLCJyZWdUaW1lIjoxNzk1Nzk2ODQyMTQ1LCJwaG9uZSI6IiIsImRlcG9zaXQiOnRydWUsInVzZXJuYW1lIjoiU0NfdHVhbjA4MDIifQ.lksV_zg2itpLKcTNWvV3uc_YmRVg04GbMfwnOYDb7mA";

const WS_URL = `wss://websocket.azhkthg1.net/wsbinary?token=${TOKEN}`;
const WS_HEADERS = {
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15",
    "Origin": "https://web.sunwin.lotto"
};

let ws = null;
let reconnectTimer = null;

function connect() {
    console.log("[*] Đang kết nối WebSocket tới Sunwin...");
    ws = new WebSocket(WS_URL, { headers: WS_HEADERS });

    ws.on('open', () => {
        console.log("[✅] Kết nối thành công. Đang chờ dữ liệu...");
    });

    ws.on('message', (msg) => {
        try {
            const data = JSON.parse(msg);
            // Lọc kết quả phiên mới (tùy cấu trúc thực tế của Sunwin)
            if (data && data.cmd === 1003 && data.d1) {
                const phien = data.sid;
                const d1 = data.d1, d2 = data.d2, d3 = data.d3;
                const tong = d1 + d2 + d3;
                const ket_qua = tong >= 11 ? "TAI" : "XIU";
                
                console.log(`[+] Nhận phiên mới: ${phien} | ${d1}-${d2}-${d3} = ${tong} (${ket_qua})`);
                
                currentData.history.push({
                    phien: phien,
                    ket_qua: ket_qua,
                    tong: tong,
                    xuc_xac_1: d1,
                    xuc_xac_2: d2,
                    xuc_xac_3: d3
                });
                
                if (currentData.history.length > 1000) currentData.history.shift();
            }
        } catch (e) {
            // Bỏ qua lỗi parse
        }
    });

    ws.on('close', () => {
        console.log("[-] Mất kết nối. Thử lại sau 5s...");
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connect, 5000);
    });

    ws.on('error', (err) => {
        console.log("[❌] Lỗi WebSocket:", err.message);
    });
}

connect();