const axios = require('axios');
const fs = require('fs');
const path = require('path');

// ==================== CẤU HÌNH ====================
const API_URL = "https://apiv3.vandatshop.site/api.php?id=sunwin&key=2";
const TELEGRAM_TOKEN = "8316878489:AAFKV5xfXdMVlQ61j6hdrCBsJU6DIg26mKU";
const TELEGRAM_CHAT_ID = "7429489890";
const CHECK_INTERVAL = 15000; // 15 giây quét 1 lần
const DATA_FILE = "history_ngtuan.json";
const PATTERN_FILE = "ttoan14.txt"; // File từ điển cầu

// ==================== BIẾN LƯU TRỮ ====================
let history = [];
let lastSessionId = null;
let lastPrediction = null;
let stats = { total: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0 };
let patternHistory = []; // Lịch sử từ file ttoan14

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

// Load file ttoan14.txt
if (fs.existsSync(PATTERN_FILE)) {
    try {
        const content = fs.readFileSync(PATTERN_FILE, 'utf8');
        const lines = content.split('\n').filter(line => line.trim() !== '');
        patternHistory = lines.map(line => {
            // Tách phần "1. XTXXTXTTXXTTXX - X"
            const parts = line.split(' - ');
            if (parts.length === 2) {
                const pattern = parts[0].split('. ')[1].trim();
                const result = parts[1].trim();
                return { pattern, result };
            }
            return null;
        }).filter(p => p !== null);
        console.log(`[📂] Đã tải ${patternHistory.length} mẫu cầu từ ${PATTERN_FILE}`);
    } catch (e) { console.log("[❌] Lỗi đọc file pattern."); }
}

function saveData() {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ history, stats, lastSessionId }, null, 2));
}

// ==================== THUẬT TOÁN PHÂN TÍCH CẦU ====================
function analyzeCau() {
    if (history.length < 10) return { pred: "TAI", conf: 50, reason: "Chưa đủ data (cần 10 phiên)" };
    
    const results = history.map(h => h.ket_qua === "TAI" ? "T" : "X");
    const last10 = results.slice(-10).join('');
    
    // 1. Tìm mẫu trong từ điển (ttoan14)
    for (let pattern of patternHistory) {
        if (pattern.pattern === last10) {
            // Tìm thấy mẫu trùng
            const pred = pattern.result === "T" ? "TAI" : "XIU";
            return { 
                pred: pred, 
                conf: 85, 
                reason: `Khớp mẫu lịch sử (${last10} → ${pattern.result})` 
            };
        }
    }
    
    // 2. Nếu không có mẫu, dùng thuật toán dự phòng
    const last = results[results.length - 1];
    
    // Bệt
    let streak = 1;
    for (let i = results.length - 2; i >= 0; i--) {
        if (results[i] === last) streak++;
        else break;
    }
    if (streak >= 4 && streak <= 5) {
        return { pred: last === "T" ? "TAI" : "XIU", conf: 75, reason: `Đu bệt ${streak} tay` };
    }
    if (streak >= 6) {
        return { pred: last === "T" ? "XIU" : "TAI", conf: 85, reason: `Bẻ bệt rồng ${streak} tay` };
    }
    
    // Cầu 1-1
    const last4 = results.slice(-4);
    if (last4[0] !== last4[1] && last4[1] !== last4[2] && last4[2] !== last4[3]) {
        return { pred: last === "T" ? "XIU" : "TAI", conf: 80, reason: "Cầu nối 1-1" };
    }
    
    // Cầu 2-2
    const last6 = results.slice(-6);
    if (last6.length === 6 && last6[0] === last6[1] && last6[1] !== last6[2] && last6[2] === last6[3] && last6[3] !== last6[4] && last6[4] === last6[5]) {
        return { pred: last6[4] === "T" ? "XIU" : "TAI", conf: 82, reason: "Cầu 2-2" };
    }
    
    // Cầu 3-3
    const last9 = results.slice(-9);
    if (last9.length === 9 && last9[0] === last9[1] && last9[1] === last9[2] && last9[3] === last9[4] && last9[4] === last9[5] && last9[6] === last9[7] && last9[7] === last9[8]) {
        return { pred: last9[6] === "T" ? "XIU" : "TAI", conf: 85, reason: "Cầu 3-3" };
    }
    
    // Fibonacci
    const fib = [1, 1, 2, 3, 5, 8];
    for (let f of fib) {
        if (results.length >= f * 2) {
            let pattern = results.slice(0, f);
            let match = true;
            for (let i = f; i < results.length && i < f * 2; i++) {
                if (results[i] !== pattern[i % f]) { match = false; break; }
            }
            if (match) return { pred: pattern[results.length % f] === "T" ? "TAI" : "XIU", conf: 86, reason: `Fibonacci chu kỳ ${f}` };
        }
    }

    // Mặc định theo xu hướng
    const trend = results.slice(-10).filter(r => r === "T").length;
    if (trend > 6) return { pred: "XIU", conf: 65, reason: "Cân bằng xu hướng Tài" };
    if (trend < 4) return { pred: "TAI", conf: 65, reason: "Cân bằng xu hướng Xỉu" };

    return { pred: last === "T" ? "TAI" : "XIU", conf: 55, reason: "Bám phiên cuối" };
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
            
            if (data.phien_truoc && data.phien_truoc !== lastSessionId) {
                const phien = data.phien_truoc;
                const ket_qua = data.ket_qua.toUpperCase() === "TAI" ? "TAI" : "XIU";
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

                // 3. Dự đoán phiên tiếp theo (Dùng thuật toán từ điển + dự phòng)
                const prediction = analyzeCau();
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
fetchData();