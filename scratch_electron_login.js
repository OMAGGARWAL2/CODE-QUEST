// Scratch: real mouse-click Login in Chromium (Electron) and see what actually happens.
const { app, BrowserWindow } = require('electron');
const path = require('path');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('allow-file-access-from-files');

const logs = [], navs = [];

app.whenReady().then(() => {
    const win = new BrowserWindow({
        show: false, width: 1280, height: 900,
        webPreferences: { sandbox: false }
    });
    win.webContents.on('console-message', (e, level, message, line, sourceId) => {
        logs.push(`[L${level}] ${String(message).slice(0, 200)}  (${String(sourceId).split('/').pop()}:${line})`);
    });
    win.webContents.on('will-navigate', (e, url) => navs.push('will-navigate -> ' + url.split('/').pop()));
    win.webContents.on('did-navigate', (e, url) => navs.push('did-navigate -> ' + url.split('/').pop()));

    win.loadFile(path.join(__dirname, 'firstpage.html')).then(() => run(win));
});

const ev = (win, code) => win.webContents.executeJavaScript(code);
const wait = ms => new Promise(r => setTimeout(r, ms));

async function run(win) {
    await wait(1500);

    console.log('\n===== 1) is anything covering the Login button? =====');
    const geom = await ev(win, `(function(){
        var b=document.getElementById('loginSubmitBtn');
        var r=b.getBoundingClientRect();
        var cx=r.left+r.width/2, cy=r.top+r.height/2;
        var top=document.elementFromPoint(cx,cy);
        return {rect:{x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)},
                topElement: top? (top.tagName+'#'+top.id+'.'+top.className) : 'none',
                coversButton: top===b||b.contains(top),
                viewport:{w:innerWidth,h:innerHeight}};
    })()`);
    console.log(JSON.stringify(geom));

    console.log('\n===== 2) EMPTY fields + real click (user says "nothing happens") =====');
    await ev(win, `(function(){document.getElementById('loginEmail').value='';document.getElementById('loginPassword').value='';document.getElementById('toast').textContent='';return 1;})()`);
    await win.webContents.sendInputEvent({ type: 'mouseDown', x: geom.rect.x + geom.rect.w / 2, y: geom.rect.y + geom.rect.h / 2, button: 'left', clickCount: 1 });
    await win.webContents.sendInputEvent({ type: 'mouseUp', x: geom.rect.x + geom.rect.w / 2, y: geom.rect.y + geom.rect.h / 2, button: 'left', clickCount: 1 });
    await wait(500);
    let st = await ev(win, `(function(){var t=document.getElementById('toast');return {toast:t.textContent,visible:t.style.display,invalid:(function(){var i=document.querySelector('#loginForm :invalid');return i?i.validationMessage:'none'})()};})()`);
    console.log(JSON.stringify(st), '  <-- no toast + an :invalid message means the browser blocked submit');

    console.log('\n===== 3) real click with a good account (seeded like signup) =====');
    await ev(win, `(function(){
        localStorage.clear();
        localStorage.setItem('TESTPAD_users',JSON.stringify([
          {id:'cq_ok',name:'Good Kid',email:'good@test.com',loginId:'good@test.com',role:'student',password:btoa('secret123')},
          {id:'cq_plain',name:'Plain Kid',email:'plain@test.com',role:'student',password:'plaintext9'},
          {id:'cq_junk',name:'Junk Kid',email:'junk@test.com',role:'student',password:btoa('undefined')}
        ]));
        document.getElementById('loginEmail').value='good@test.com';
        document.getElementById('loginPassword').value='secret123';
        return 1;})()`);
    navs.length = 0;
    await win.webContents.sendInputEvent({ type: 'mouseDown', x: geom.rect.x + geom.rect.w / 2, y: geom.rect.y + geom.rect.h / 2, button: 'left', clickCount: 1 });
    await win.webContents.sendInputEvent({ type: 'mouseUp', x: geom.rect.x + geom.rect.w / 2, y: geom.rect.y + geom.rect.h / 2, button: 'left', clickCount: 1 });
    await wait(1500);
    console.log('navigations:', JSON.stringify(navs));
    console.log('session now:', await ev(win, `localStorage.getItem('CodeQuest_active_session')`));

    console.log('\n===== 4) failure paths: unknown id / wrong key / plain-stored / junk-stored =====');
    // back to the login page (navigation already moved us); load it again
    await win.loadFile(path.join(__dirname, 'firstpage.html'));
    await wait(800);
    await ev(win, `localStorage.setItem('TESTPAD_users',JSON.stringify([
          {id:'cq_ok',name:'Good Kid',email:'good@test.com',loginId:'good@test.com',role:'student',password:btoa('secret123')},
          {id:'cq_plain',name:'Plain Kid',email:'plain@test.com',role:'student',password:'plaintext9'},
          {id:'cq_junk',name:'Junk Kid',email:'junk@test.com',role:'student',password:btoa('undefined')}
        ]));return 1;`);

    async function tryLogin(email, pass) {
        navs.length = 0;
        const r = await ev(win, `(function(){
            document.getElementById('toast').textContent='';
            document.getElementById('loginEmail').value=${JSON.stringify(email)};
            document.getElementById('loginPassword').value=${JSON.stringify(pass)};
            document.getElementById('loginForm').requestSubmit();
            var t=document.getElementById('toast');
            return {toast:t.textContent,visible:t.style.display};
        })()`);
        await wait(900);
        return Object.assign(r, { navigated: navs.join(' | ') || 'NO NAVIGATION' });
    }
    console.log('unknown id     :', JSON.stringify(await tryLogin('nobody@test.com', 'whatever1')));
    console.log('wrong key      :', JSON.stringify(await tryLogin('good@test.com', 'wrongpass')));
    console.log('plain-stored   :', JSON.stringify(await tryLogin('plain@test.com', 'plaintext9')));
    console.log('junk secret    :', JSON.stringify(await tryLogin('junk@test.com', 'anypass1')));
    console.log('good account   :', JSON.stringify(await tryLogin('good@test.com', 'secret123')));

    console.log('\n===== page console (errors/warnings) =====');
    logs.forEach(l => console.log('  ' + l));

    app.quit();
}
