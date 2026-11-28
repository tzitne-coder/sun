const axios = require('axios');
const fs = require('fs');
const path = require('path');

// ==================== CẤU HÌNH ====================
const API_URL = "https://apiv3.vandatshop.site/api.php?id=sunwin&key=2";
const TELEGRAM_TOKEN = "8316878489:AAFKV5xfXdMVlQ61j6hdrCBsJU6DIg26mKU";
const TELEGRAM_CHAT_ID = "7429489890";
const CHECK_INTERVAL = 15000; // 15 giây quét 1 lần
const DATA_FILE = "history_data.json";

// ==================== BIẾN LƯU TRỮ ====================
let history = [];
let lastSessionId = null;
let lastPrediction = null;
let stats = { total: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0 };

// ==================== LOAD DỮ LIỆU CŨ ====================
if (fs.existsSync(DATA_FILE)) {
    try {
        const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        history = data.history || [];
        stats = data.stats || stats;
        lastSessionId = data.lastSessionId || null;
        console.log(`[📂] Đã tải ${history.length} phiên từ file.`);
    } catch (e) { console.log("[❌] Lỗi đọc file history."); }
}

function saveData() {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ history, stats, lastSessionId }, null, 2));
}

// ==================== THUẬT TOÁN PHÂN TÍCH CẦU (BẢN RÚT GỌN) ====================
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

// ==================== GỬI TELEGRAM ====================
async function sendTelegram(message) {
    try {
        const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`;
        await axios.post(url, {
            chat_id: TELEGRAM_CHAT_ID,
            text: message,
            parse_mode: 'HTML'
        });
        console.log("[📤] Đã gửi Telegram.");
    } catch (e) {
        console.log("[❌] Lỗi gửi Telegram:", e.message);
    }
}

// ==================== CÀO DỮ LIỆU & PHÂN TÍCH ====================
async function fetchData() {
    try {
        const res = await axios.get(API_URL, { timeout: 10000 });
        if (res.status === 200 && res.data) {
            const data = res.data;
            
            // Nếu có phiên mới
            if (data.phien_truoc && data.phien_truoc !== lastSessionId) {
                const phien = data.phien_truoc;
                const ket_qua = data.ket_qua.toUpperCase();
                const tong = data.tong;
                const d1 = data.xuc_xac1;
                const d2 = data.xuc_xac2;
                const d3 = data.xuc_xac3;

                // 1. Kiểm tra dự đoán cũ
                let predictionCorrect = false;
                if (lastPrediction) {
                    predictionCorrect = (lastPrediction === ket_qua);
                    stats.total++;
                    if (predictionCorrect) {
                        stats.correct++;
                        stats.streak++;
                        if (stats.streak > stats.bestStreak) stats.bestStreak = stats.streak;
                    } else {
                        stats.wrong++;
                        stats.streak = 0;
                    }
                }

                // 2. Lưu lịch sử
                history.push({ phien, d1, d2, d3, tong, ket_qua });
                if (history.length > 1000) history.shift();
                lastSessionId = phien;

                // 3. Dự đoán phiên tiếp theo (Dùng thuật toán của mày hoặc API)
                // Ở đây tao dùng dự đoán từ API cho nhanh
                const prediction = {
                    pred: data.du_doan.toUpperCase(),
                    conf: parseInt(data.do_tin_cay),
                    reason: data.cau || "API dự đoán"
                };
                lastPrediction = prediction.pred;

                // 4. Tạo tin nhắn Telegram
                const msg = `
🎲 <b>KẾT QUẢ PHIÊN ${phien}</b>
-------------------------
🎯 Xúc xắc: <b>${d1} - ${d2} - ${d3}</b> (Tổng: ${tong})
🏆 Kết quả: <b>${ket_qua === 'TAI' ? 'TÀI' : 'XỈU'}</b>
-------------------------
🔮 <b>DỰ ĐOÁN PHIÊN ${data.phien_hien_tai}</b>
Dự đoán: <b>${prediction.pred === 'TAI' ? 'TÀI' : 'XỈU'}</b>
Độ tin cậy: ${prediction.conf}%
Lý do: ${prediction.reason}
-------------------------
📈 Thống kê: Đúng ${stats.correct}/${stats.total} (${((stats.correct/Math.max(stats.total,1))*100).toFixed(1)}%)
${predictionCorrect ? '✅ Dự đoán trước đó CHÍNH XÁC' : '❌ Dự đoán trước đó SAI'}
                `;

                console.log(`\n🎲 Phiên ${phien}: ${d1}-${d2}-${d3} = ${tong} (${ket_qua})`);
                console.log(`🔮 Dự đoán phiên tới: ${prediction.pred} (${prediction.conf}%) - ${prediction.reason}`);
                console.log(`📊 Thống kê: ${stats.correct}/${stats.total}`);
                
                await sendTelegram(msg);
                saveData();
            }
        }
    } catch (e) {
        console.log(`[❌] Lỗi gọi API: ${e.message}`);
    }
}

// ==================== KHỞI CHẠY ====================
console.log("[*] Bot Tài Xỉu đang chạy...");
setInterval(fetchData, CHECK_INTERVAL);
fetchData(); // Chạy lần đầu