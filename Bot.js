const { default: makeWASocket, useMultiFileAuthState, downloadMediaMessage } = require('@whiskeysockets/baileys');
const { exec } = require('child_process');
const fs = require('fs');
const OWNER = '201060699376@s.whatsapp.net';
let autoReply = false;
let linkStep = {};
let pendingUser = null;
let lastLink = {};
let deletedCache = {};
const COMMANDS = [
    { emoji: '🖼️', name: 'تنزيل البروفايل', cmd: 'بروفايل' },
    { emoji: '🔗', name: 'ربط', cmd: 'ربط' },
    { emoji: '💬', name: 'الرد التلقائي', cmd: 'تشغيل / ايقاف' },
    { emoji: '📥', name: 'تحميل الفيديوهات', cmd: 'تحميل' },
    { emoji: '👀', name: 'كشف رسايل المرة الواحدة', cmd: 'اوتوماتيك' },
    { emoji: '🗑️', name: 'كشف الرسايل المحذوفة', cmd: 'عرض' },
];
function norm(s){ return s.replace(/إ|أ|آ/g,'ا').trim(); }
async function downloadVideo(sock, jid, url){
    await sock.sendMessage(jid, { text: 'بنزل الفيديو... ⏳' });
    try {
        if (url.includes('tiktok.com')) {
            const res = await fetch('https://www.tikwm.com/api/?url=' + encodeURIComponent(url));
            const data = await res.json();
            const videoUrl = data?.data?.wmplay;
            if (!videoUrl) throw new Error('no url');
            const vres = await fetch(videoUrl);
            const buf = Buffer.from(await vres.arrayBuffer());
            const file = 'video_' + Date.now() + '.mp4';
            fs.writeFileSync(file, buf);
            await sock.sendMessage(jid, { video: fs.readFileSync(file), caption: 'تم التنزيل بواسطة mora\nالفيديو الاصلي: ' + url });
            try{ fs.unlinkSync(file); }catch(e){}
            return;
        }
        const file = 'video_' + Date.now() + '.mp4';
        exec(`yt-dlp -f "mp4" -o "${file}" "${url}"`, async (err) => {
            if (err || !fs.existsSync(file)) return await sock.sendMessage(jid, { text: 'مقدرتش انزل الفيديو ❌' });
            await sock.sendMessage(jid, { video: fs.readFileSync(file), caption: 'تم التنزيل بواسطة mora' });
            try{ fs.unlinkSync(file); }catch(e){}
        });
    } catch (e) {
        await sock.sendMessage(jid, { text: 'مقدرتش انزل الفيديو، جرب لينك تاني ❌' });
    }
}async function start() {
    const { state, saveCreds } = await useMultiFileAuthState('auth');
    const sock = makeWASocket({ auth: state, printQRInTerminal: false, browser: ["Windows", "Chrome", "1.0"] });
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', async (u) => {
        if (u.connection === 'open') console.log('البوت اشتغل ✅');
        if (u.connection === 'close') setTimeout(() => start(), 3000);
    });
    sock.ev.on('messages.upsert', async (m) => {
        const msg = m.messages[0];
        if (!msg.message) return;
        const raw = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
        const text = norm(raw);
        const jid = msg.key.remoteJid;
        const sender = msg.key.participant || jid;
        const isOwner = sender === OWNER || jid === OWNER || msg.key.fromMe;
        if (msg.message.protocolMessage && msg.message.protocolMessage.type === 0) {
            let delKey = msg.message.protocolMessage.key;
            let delId = delKey.id;
            if (deletedCache[delId]) {
                deletedCache['last_' + jid] = deletedCache[delId];
                await sock.sendMessage(jid, { text: '🗑️ حد مسح رسالة:\n\n' + deletedCache[delId] + '\n\nاكتب: عرض عشان تشوفها تاني' });
            }
            return;
        }
        if (raw) deletedCache[msg.key.id] = raw;
        if (text === 'عرض' || text === 'اعرض' || text === 'عرض المحذوف') {
            let last = deletedCache['last_' + jid];
            if (!last) return await sock.sendMessage(jid, { text: 'مفيش رسالة محذوفة لسه ❌' });
            return await sock.sendMessage(jid, { text: '🗑️ اخر رسالة محذوفة:\n\n' + last });
        }
        let viewOnce = msg.message.viewOnceMessage || msg.message.viewOnceMessageV2 || msg.message.viewOnceMessageV2Extension;
        if (viewOnce) {
            let inner = viewOnce.message || viewOnce;
            let img = inner.imageMessage;
            let vid = inner.videoMessage;
            let aud = inner.audioMessage;
            try {
                if (img) {
                    const buf = await downloadMediaMessage(msg, 'buffer', {}, { logger: console, reuploadRequest: sock.updateMediaMessage });
                    await sock.sendMessage(jid, { image: buf, caption: '👀 دي كانت رسالة مرة واحدة - تقدر تفتحها وتنزلها اكتر من مرة - mora' });
                } else if (vid) {
                    const buf = await downloadMediaMessage(msg, 'buffer', {}, { logger: console, reuploadRequest: sock.updateMediaMessage });
                    await sock.sendMessage(jid, { video: buf, caption: '👀 دي كانت رسالة مرة واحدة - تقدر تفتحها وتنزلها اكتر من مرة - mora' });
                } else if (aud) {
                    const buf = await downloadMediaMessage(msg, 'buffer', {}, { logger: console, reuploadRequest: sock.updateMediaMessage });
                    await sock.sendMessage(jid, { audio: buf, mimetype: 'audio/ogg; codecs=opus', ptt: true });
                    await sock.sendMessage(jid, { text: '👀 دي كانت رسالة صوتية مرة واحدة - تقدر تسمعها وتنزلها اكتر من مرة - mora' });
                }
            } catch (e) {
                await sock.sendMessage(jid, { text: 'مقدرتش اكشف رسالة المرة الواحدة ❌' });
            }
            return;
        }
        if (text === 'ايقاف الرد' || text === 'ايقاف الرد التلقائي' || text === 'ايقاف') {
            if (!isOwner) return;
            autoReply = false;
            return await sock.sendMessage(jid, { text: 'تم ايقاف الرد التلقائي خالص ✅' });
        }
        if (text === 'تشغيل الرد' || text === 'تشغيل الرد التلقائي' || text === 'تشغيل') {
            if (!isOwner) return;
            autoReply = true;
            return await sock.sendMessage(jid, { text: 'تم تشغيل الرد ✅' });
        }
        if (text === 'اوامر' || text === 'القائمة' || text === 'قايمة' || text === 'menu') {
            let list = '🤖 اوامر البوت:\n\n';
            COMMANDS.forEach(c => { list += `${c.emoji} ${c.name} - ${c.cmd}\n`; });
            list += '\n👨‍💻 تم التطوير بواسطة Mora ✨';
            return await sock.sendMessage(jid, { text: list });
        }
        if (text === 'بروفايل') {
            try {
                const url = await sock.profilePictureUrl(jid, 'image');
                await sock.sendMessage(jid, { image: { url: url }, caption: 'تم التطوير بواسطة mora' });
            } catch (e) {
                await sock.sendMessage(jid, { text: 'مقدرتش اجيب صورته 🔒' });
            }
            return;
        }
        if (text === 'ربط') {
            if (isOwner) return await sock.sendMessage(jid, { text: 'انت المطور، استنى حد يطلب ربط واكتب: ان موافق' });
            pendingUser = jid;
            linkStep[jid] = 'wait_approve';
            await sock.sendMessage(jid, { text: 'يجب الحصول على الموافقة من المطور mora ⏳' });
            await sock.sendMessage(OWNER, { text: 'حد عايز يربط:\n' + jid + '\nاكتب: ان موافق' });
            return;
        }
        if (text === 'ان موافق' || text === 'موافق' || text === 'انا موافق') {
            if (!isOwner) return await sock.sendMessage(jid, { text: 'انت مش المطور ❌' });
            if (!pendingUser) return await sock.sendMessage(jid, { text: 'مفيش حد طلب ربط' });
            linkStep[pendingUser] = 'wait_number';
            await sock.sendMessage(pendingUser, { text: 'المطور وافق ✅\nيرجى ادخال رقمك مع 20\nمثال: 201060699376' });
            await sock.sendMessage(jid, { text: 'تمام، وافقت عليه ✅' });
            return;
        }
        if (linkStep[jid] === 'wait_number') {
            let num = raw.replace(/[^0-9]/g, '');
            if (num.startsWith('0')) num = '20' + num.slice(1);
            if (num.length < 12 || !num.startsWith('20')) return await sock.sendMessage(jid, { text: 'اكتب الرقم صح مع 20' });
            linkStep[jid] = 'done';
            await sock.sendMessage(jid, { text: 'بجيب كود الربط...' });
            try {
                const { state: st2, saveCreds: save2 } = await useMultiFileAuthState('link_' + num);
                const sock2 = makeWASocket({ auth: st2, printQRInTerminal: false, browser: ["Windows", "Chrome", "1.0"] });
                sock2.ev.on('creds.update', save2);
                await new Promise(r => setTimeout(r, 3000));
                const code = await sock2.requestPairingCode(num);
                await sock.sendMessage(jid, { text: 'كود الربط:\n' + code });
                setTimeout(()=>{ try{sock2.end()}catch(e){} }, 10000);
            } catch (e) {
                await sock.sendMessage(jid, { text: 'مقدرتش اطلع الكود ❌' });
            }
            return;
        }
        const linkMatch = raw.match(/https?:\/\/[^\s]+/);
        if (linkMatch) {
            const url = linkMatch[0];
            lastLink[jid] = url;
            if (text.includes('تحميل')) return await downloadVideo(sock, jid, url);
            return await sock.sendMessage(jid, { text: 'تمام، لقيت اللينك ✅\nاكتب: تحميل' });
        }
        if (text === 'تحميل') {
            if (!lastLink[jid]) return await sock.sendMessage(jid, { text: 'ابعت اللينك الاول' });
            return await downloadVideo(sock, jid, lastLink[jid]);
        }
        if (!autoReply) return;
        if (text === 'هاي') await sock.sendMessage(jid, { text: 'عايز ايه' });
    });
}
start();