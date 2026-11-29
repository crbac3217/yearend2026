/**
 * 연말 설문 첨부 업로드 → 내 Google Drive 폴더에 저장하는 웹앱.
 *
 * 설치:
 *  1) https://script.google.com 에서 새 프로젝트 → 이 파일 내용을 Code.gs에 붙여넣기
 *  2) 배포 > 새 배포 > 유형: 웹 앱
 *       - 다음 사용자로 실행: 나
 *       - 액세스 권한: 모든 사용자
 *     배포 → Drive 접근 권한 승인
 *  3) 나오는 "웹 앱 URL"을 js/config.js 의 UPLOAD_URL 에 붙여넣기
 *  (코드를 고친 뒤엔 배포 관리 > 편집 > 새 버전으로 다시 배포해야 반영됩니다)
 *
 * 저장 위치: 내 Drive > "연말설문 첨부" > 사람 이름 폴더. 파일은 '링크가 있는 모든 사용자 보기'로 공유됨.
 */
const ROOT_FOLDER = '연말설문 첨부';
const TMP_FOLDER = '_tmp';
const MAX_BYTES = 60 * 1024 * 1024;

function sub_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function root_() {
  const it = DriveApp.getFoldersByName(ROOT_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_FOLDER);
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
const clean_ = (s) => String(s || '').replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 80);

function doGet() { return out_({ ok: true, hello: 'yearend upload' }); }

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const id = String(d.uploadId || '');
    if (!/^[a-z0-9]{6,40}$/i.test(id)) throw new Error('bad id');
    const tmp = sub_(root_(), TMP_FOLDER);

    if (d.action === 'chunk') {
      const idx = parseInt(d.index, 10);
      if (!(idx >= 0 && idx < 200) || typeof d.data !== 'string') throw new Error('bad chunk');
      tmp.createFile(id + '_' + ('000' + idx).slice(-3), d.data, MimeType.PLAIN_TEXT);
      return out_({ ok: true });
    }

    if (d.action === 'finish') {
      const mime = String(d.mime || '');
      if (!/^(image|video)\//.test(mime)) throw new Error('only image/video');
      const total = parseInt(d.total, 10);
      const files = [];
      const it = tmp.searchFiles("title contains '" + id + "_'");
      while (it.hasNext()) files.push(it.next());
      files.sort((a, b) => (a.getName() < b.getName() ? -1 : 1));
      if (files.length !== total) throw new Error('missing chunks ' + files.length + '/' + total);
      let b64 = '';
      files.forEach((f) => { b64 += f.getBlob().getDataAsString(); });
      const bytes = Utilities.base64Decode(b64);
      if (bytes.length > MAX_BYTES) throw new Error('too large');
      const name = Date.now() + '_' + clean_(d.who) + '_' + clean_(d.name);
      const folder = sub_(root_(), clean_(d.who) || 'unknown');
      const file = folder.createFile(Utilities.newBlob(bytes, mime, name));
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      files.forEach((f) => f.setTrashed(true));
      return out_({ ok: true, id: file.getId() });
    }
    throw new Error('bad action');
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}
