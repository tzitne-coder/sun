const { spawn } = require('child_process');

console.log("[*] Khởi động bot cào dữ liệu...");
const botCao = spawn('node', ['bot_full.js'], { stdio: 'inherit' });

console.log("[*] Khởi động bot phân tích...");
const botPhanTich = spawn('node', ['cchothh.js'], { stdio: 'inherit' });

process.on('SIGINT', () => {
    botCao.kill();
    botPhanTich.kill();
    process.exit();
});