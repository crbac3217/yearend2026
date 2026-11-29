// 운동회 앱(TrackAndField)과 같은 Firebase 프로젝트를 씁니다.
// → participants(명단) / logins(이름+PIN)를 그대로 공유하므로 운동회에서 설정한 PIN으로 로그인됩니다.
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAbDBMKlfuVUqRu40SJtpGk0_5M0nxA_Sw",
  authDomain: "burqtracknfield.firebaseapp.com",
  projectId: "burqtracknfield",
  storageBucket: "burqtracknfield.firebasestorage.app",
  messagingSenderId: "1065903903431",
  appId: "1:1065903903431:web:4928bcad9e62a6bc6364e2",
};

// 시상식 날짜 (상장에 찍힘)
const CEREMONY_DATE = "2026년 12월 12일";

// 시상 순서를 통째로 지정 (A > B > C ... > 마지막 > A). 비워두면(null) 아래 규칙으로 자동 생성.
const RING_ORDER = [
  "김여경", "송예림", "전주현", "박지원", "박시안", "강이수",
  "이재열", "송효준", "박종혁", "홍상웅", "황은비", "최연수",
];

// (RING_ORDER가 null일 때만 사용) 시상 대상 고정 ("누가 > 누구에게"). 나머지는 자동으로 파트너가 아닌 사람끼리 한 바퀴 돌게 채워짐.
const FIXED_EDGES = {
  강이수: "송효준",
  박시안: "박지원",
  황은비: "김여경",
  김여경: "송예림",
  송예림: "전주현",
};

// 시상 고리에서 제외 (상을 주지도 받지도 않음. Q1·Q3는 그대로 응답)
const RING_EXCLUDE = ["이학균"];

// 실시간 결과 페이지(results.html)를 볼 수 있는 사람
const RESULTS_ADMIN = "이학균";

// 첨부 파일 용량 제한(MB)
const MAX_IMAGE_MB = 10;
const MAX_VIDEO_MB = 30;

// 사진/영상 업로드 웹앱 주소 (apps-script/Code.gs 배포 후 나오는 URL). 비워두면 첨부 기능이 숨겨짐.
const UPLOAD_URL = "https://script.google.com/macros/s/AKfycbyOhXDrikcCPQIovm_o1_IkIdCCC7Tk3cafz-btr4QGGR35icFcQnS5S5tYUkPFBDrURQ/exec";

// Drive 파일 보여주기용 주소 helper
const driveImg = (id) => `https://drive.google.com/thumbnail?id=${id}&sz=w1600`;
const driveView = (id) => `https://drive.google.com/file/d/${id}/view`;
const drivePreview = (id) => `https://drive.google.com/file/d/${id}/preview`;

// 대상 후보로 뽑을 수 있는 개수
const TOP_PICK_COUNT = 3;

// 응답 저장 컬렉션
const RESPONSES_COLLECTION = "yearEndSurvey";
