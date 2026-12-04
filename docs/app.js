import {
  GAME_LANGUAGES,
  buildPatchedSaveList,
  buildPatchedSystemSave,
  inspectSaveFile,
} from './savelist.js';

const I18N = {
  th: {
    badge: 'ประมวลผลในเครื่อง 100%',
    title: 'Village in the Shade — เปลี่ยนภาษาไฟล์เซฟ',
    subtitle:
      'เลือกไฟล์ <code>save.lst</code> (เปลี่ยนภาษาของแต่ละช่องเซฟ) หรือ <code>.systemsave</code> (เปลี่ยนภาษาเมนูหน้าแรก) ทำงานในเบราว์เซอร์ของคุณเท่านั้น <strong>ไม่มีการอัปโหลดไฟล์ขึ้นเซิร์ฟเวอร์</strong>',
    pathLabel: 'ตำแหน่งโฟลเดอร์เซฟบน Windows:',
    copyBtn: 'คัดลอก',
    copiedBtn: 'คัดลอกแล้ว ✓',
    dropTitle: 'ลากไฟล์ <code>save.lst</code> หรือ <code>.systemsave</code> มาวางที่นี่',
    dropHint: 'หรือกดปุ่มด้านล่างเพื่อเลือกไฟล์จากเครื่องของคุณ (เลือกพร้อมกันทั้ง 2 ไฟล์ได้)',
    pickBtn: 'เลือกไฟล์เซฟ',
    saveListHeading: 'รายการช่องเซฟใน save.lst',
    setAllEn: 'ตั้งทุกช่องเป็น English',
    downloadSaveList: 'บันทึกและดาวน์โหลด save.lst',
    sysSaveHeading: 'ภาษาเมนูหลักใน .systemsave',
    downloadSysSave: 'บันทึกและดาวน์โหลด .systemsave',
    sysSettingTitle: 'SETTING_DISPLAY_LANGUAGE (คีย์ 30001)',
    sysSettingDesc: 'คุมภาษาของหน้าเมนูแรกและหน้า Options ก่อนโหลดเข้าเซฟ',
    langLabel: 'ภาษา:',
    howTitle: 'วิธีใช้งานสั้นๆ',
    how1: 'สำรองไฟล์ <code>save.lst</code> (และ <code>.systemsave</code>) เดิมไว้ก่อนเพื่อความปลอดภัย',
    how2: 'เลือกไฟล์ <code>save.lst</code> แล้วเปลี่ยนภาษาของช่องเซฟที่ต้องการ',
    how3: 'กด <strong>บันทึกและดาวน์โหลด save.lst</strong> แล้วนำไฟล์ไปวางทับในโฟลเดอร์เซฟของเกม',
    how4: 'เข้าเกมแล้วโหลดเซฟตามปกติ (ตัวเกมจะอ่านภาษาที่แก้ไว้จาก <code>save.lst</code> ทันที)',
    footerNote: 'Client-side only • ข้อมูลทุกอย่างประมวลผลในเบราว์เซอร์ของคุณ',
    slotLabel: (n, idx) => (n ? `ช่องที่ ${n}` : `รายการที่ ${idx}`),
    playerMeta: (name, time, file) =>
      `ผู้เล่น: ${name || '-'} • เวลาเล่น: ${time || '-'} • ไฟล์: ${file}`,
    saveListMetaText: (count, len) => `พบทั้งหมด ${count} ช่องเซฟ (${len} bytes)`,
    sysSaveMetaText: (len) => `ขนาดไฟล์ ${len.toLocaleString()} bytes`,
    loadedMsg: (name, kind) => `อ่านไฟล์ ${name} (${kind}) สำเร็จ พร้อมแก้ไข`,
    savedMsg: (name) => `สร้างไฟล์ ${name} ใหม่และตรวจสอบความถูกต้องแล้ว กำลังดาวน์โหลด...`,
    errPrefix: 'เกิดข้อผิดพลาด: ',
  },
  en: {
    badge: '100% Client-Side',
    title: 'Village in the Shade — Save Language Editor',
    subtitle:
      'Open <code>save.lst</code> (per-slot save language) or <code>.systemsave</code> (title/options language). Runs locally in your browser — <strong>nothing is uploaded</strong>.',
    pathLabel: 'Windows Save Folder:',
    copyBtn: 'Copy',
    copiedBtn: 'Copied ✓',
    dropTitle: 'Drop <code>save.lst</code> or <code>.systemsave</code> here',
    dropHint: 'Or click below to choose file(s) from your device',
    pickBtn: 'Choose Save File(s)',
    saveListHeading: 'Save Slots in save.lst',
    setAllEn: 'Set All to English',
    downloadSaveList: 'Save & Download save.lst',
    sysSaveHeading: 'Main Menu Language in .systemsave',
    downloadSysSave: 'Save & Download .systemsave',
    sysSettingTitle: 'SETTING_DISPLAY_LANGUAGE (Key 30001)',
    sysSettingDesc: 'Controls the title screen and Options menu before loading a save.',
    langLabel: 'Language:',
    howTitle: 'Quick Guide',
    how1: 'Back up your original <code>save.lst</code> (and <code>.systemsave</code>) first.',
    how2: 'Load <code>save.lst</code> and pick the target language for each slot.',
    how3: 'Click <strong>Save & Download save.lst</strong> and replace the file in your save folder.',
    how4: 'Launch the game and load your save — the new language applies immediately.',
    footerNote: 'Client-side only • Everything stays in your browser',
    slotLabel: (n, idx) => (n ? `Slot ${n}` : `Entry ${idx}`),
    playerMeta: (name, time, file) =>
      `Player: ${name || '-'} • Play Time: ${time || '-'} • File: ${file}`,
    saveListMetaText: (count, len) => `Found ${count} save slot(s) (${len} bytes)`,
    sysSaveMetaText: (len) => `File size: ${len.toLocaleString()} bytes`,
    loadedMsg: (name, kind) => `Loaded ${name} (${kind}) successfully.`,
    savedMsg: (name) => `Verified and downloaded patched ${name}.`,
    errPrefix: 'Error: ',
  },
};

let uiLang = 'th';
let parsedSaveList = null;
let parsedSystemSave = null;
const slotLanguageEdits = {};

const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const pickFileBtn = document.getElementById('pickFileBtn');
const statusBanner = document.getElementById('statusBanner');
const saveListSection = document.getElementById('saveListSection');
const saveListMeta = document.getElementById('saveListMeta');
const slotsGrid = document.getElementById('slotsGrid');
const setAllEnBtn = document.getElementById('setAllEnBtn');
const downloadSaveListBtn = document.getElementById('downloadSaveListBtn');
const systemSaveSection = document.getElementById('systemSaveSection');
const sysSaveMeta = document.getElementById('sysSaveMeta');
const sysLangSelect = document.getElementById('sysLangSelect');
const downloadSysSaveBtn = document.getElementById('downloadSysSaveBtn');
const copyPathBtn = document.getElementById('copyPathBtn');
const uiLangToggle = document.getElementById('uiLangToggle');

function t() {
  return I18N[uiLang];
}

function showStatus(msg, type = 'ok') {
  statusBanner.textContent = msg;
  statusBanner.className = `status ${type}`;
}

function applyUiLanguage() {
  const dict = t();
  document.documentElement.lang = uiLang;
  uiLangToggle.textContent = uiLang === 'th' ? 'EN' : 'TH';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key]) {
      el.innerHTML = dict[key];
    }
  });
  if (parsedSaveList) renderSaveList();
  if (parsedSystemSave) renderSystemSave();
}

function populateLanguageSelect(selectEl, selectedId) {
  selectEl.innerHTML = '';
  for (const lang of GAME_LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = String(lang.id);
    opt.textContent = `${lang.name} [${lang.id}]`;
    if (lang.id === selectedId) opt.selected = true;
    selectEl.appendChild(opt);
  }
}

function renderSaveList() {
  if (!parsedSaveList) return;
  const dict = t();
  saveListSection.classList.remove('hidden');
  saveListMeta.textContent = dict.saveListMetaText(
    parsedSaveList.entries.length,
    parsedSaveList.raw.length
  );
  slotsGrid.innerHTML = '';

  for (const entry of parsedSaveList.entries) {
    const currentLangId =
      slotLanguageEdits[entry.entryIndex] !== undefined
        ? slotLanguageEdits[entry.entryIndex]
        : entry.languageId;

    const card = document.createElement('div');
    card.className = 'slot-card';

    const info = document.createElement('div');
    info.className = 'slot-info';

    const title = document.createElement('div');
    title.className = 'slot-title';
    const pill = document.createElement('span');
    pill.className = 'slot-pill';
    pill.textContent = dict.slotLabel(entry.slotNumber, entry.entryIndex);
    const nameSpan = document.createElement('span');
    nameSpan.textContent = entry.playerName || entry.title;
    title.append(pill, nameSpan);

    const meta = document.createElement('div');
    meta.className = 'slot-meta';
    meta.textContent = dict.playerMeta(entry.playerName, entry.playTime, entry.fileName);

    info.append(title, meta);

    const control = document.createElement('div');
    control.className = 'slot-control';

    const label = document.createElement('label');
    const selId = `slotLang-${entry.entryIndex}`;
    label.setAttribute('for', selId);
    label.textContent = dict.langLabel;

    const select = document.createElement('select');
    select.id = selId;
    populateLanguageSelect(select, currentLangId);
    select.addEventListener('change', (e) => {
      slotLanguageEdits[entry.entryIndex] = Number(e.target.value);
    });

    control.append(label, select);
    card.append(info, control);
    slotsGrid.appendChild(card);
  }
}

function renderSystemSave() {
  if (!parsedSystemSave) return;
  const dict = t();
  systemSaveSection.classList.remove('hidden');
  sysSaveMeta.textContent = dict.sysSaveMetaText(parsedSystemSave.raw.length);
  populateLanguageSelect(sysLangSelect, parsedSystemSave.languageId);
}

function triggerDownload(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function handleFiles(fileList) {
  const dict = t();
  const files = Array.from(fileList || []);
  if (!files.length) return;

  const loaded = [];
  try {
    for (const file of files) {
      const buf = new Uint8Array(await file.arrayBuffer());
      const parsed = inspectSaveFile(buf);
      if (parsed.kind === 'save.lst') {
        parsedSaveList = parsed;
        Object.keys(slotLanguageEdits).forEach((k) => delete slotLanguageEdits[k]);
        for (const entry of parsed.entries) {
          slotLanguageEdits[entry.entryIndex] = entry.languageId;
        }
        renderSaveList();
        loaded.push(dict.loadedMsg(file.name, 'save.lst'));
      } else if (parsed.kind === '.systemsave') {
        parsedSystemSave = parsed;
        renderSystemSave();
        loaded.push(dict.loadedMsg(file.name, '.systemsave'));
      }
    }
    if (loaded.length) {
      showStatus(loaded.join(' | '), 'ok');
    }
  } catch (err) {
    showStatus(`${dict.errPrefix}${err.message || err}`, 'err');
  }
}

pickFileBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput.click();
});

dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener('change', () => {
  handleFiles(fileInput.files);
  fileInput.value = '';
});

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('drag-over');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  handleFiles(e.dataTransfer.files);
});

setAllEnBtn.addEventListener('click', () => {
  if (!parsedSaveList) return;
  for (const entry of parsedSaveList.entries) {
    slotLanguageEdits[entry.entryIndex] = 1;
  }
  renderSaveList();
});

downloadSaveListBtn.addEventListener('click', () => {
  if (!parsedSaveList) return;
  const dict = t();
  try {
    const out = buildPatchedSaveList(parsedSaveList, slotLanguageEdits);
    triggerDownload(out, 'save.lst');
    showStatus(dict.savedMsg('save.lst'), 'ok');
  } catch (err) {
    showStatus(`${dict.errPrefix}${err.message || err}`, 'err');
  }
});

downloadSysSaveBtn.addEventListener('click', () => {
  if (!parsedSystemSave) return;
  const dict = t();
  try {
    const out = buildPatchedSystemSave(parsedSystemSave, Number(sysLangSelect.value));
    triggerDownload(out, '.systemsave');
    showStatus(dict.savedMsg('.systemsave'), 'ok');
  } catch (err) {
    showStatus(`${dict.errPrefix}${err.message || err}`, 'err');
  }
});

copyPathBtn.addEventListener('click', async () => {
  const pathText = document.getElementById('savePathCode').textContent;
  try {
    await navigator.clipboard.writeText(pathText);
    copyPathBtn.textContent = t().copiedBtn;
    setTimeout(() => {
      copyPathBtn.textContent = t().copyBtn;
    }, 1500);
  } catch {
    // Fallback ignored if clipboard permission blocked
  }
});

uiLangToggle.addEventListener('click', () => {
  uiLang = uiLang === 'th' ? 'en' : 'th';
  applyUiLanguage();
});

applyUiLanguage();
