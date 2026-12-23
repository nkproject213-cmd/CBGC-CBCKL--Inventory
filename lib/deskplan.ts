// Render a separate document so the editor has its own CSS, canvas and keyboard shortcuts.
export function renderDeskplan(room: string) {
  const safeRoom = JSON.stringify(JSON.parse(room)).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#ffffff">
  <title>Deskplan · 3D 책상 배치</title>
  <link rel="stylesheet" href="/deskplan-assets/style.css">
  <link rel="icon" href="/deskplan-assets/mark.svg" type="image/svg+xml">
</head>
<body>
<header>
  <div class="brand"><img src="/deskplan-assets/mark.svg" alt="" width="34" height="34">Deskplan</div>
  <div class="titlebox"><i class="divider"></i><button id="nameBtn" title="배치안 이름 변경"><span id="name">전산교육실</span><i data-i="Pencil"></i></button></div>
  <div class="modes" role="group" aria-label="보기 방식">
    <button id="three" class="on"><i data-i="Box"></i>3D 보기</button>
    <button id="two"><i data-i="PanelsTopLeft"></i>평면도</button>
  </div>
  <div class="headright">
    <button id="undo" class="icon" title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled><i data-i="Undo2"></i></button>
    <button id="redo" class="icon" title="다시 실행 (Ctrl+Shift+Z)" aria-label="다시 실행" disabled><i data-i="Redo2"></i></button>
    <i class="divider"></i>
    <div class="anchored">
      <button id="fileBtn" aria-haspopup="true" aria-expanded="false" class="outline"><i data-i="Download"></i><span>내보내기</span><i data-i="ChevronDown"></i></button>
      <div id="fileMenu" class="fly" hidden>
        <button id="png"><i data-i="Image"></i>배치 이미지 저장 <small>PNG</small></button>
        <button id="json"><i data-i="FileDown"></i>배치안 저장 <small>JSON</small></button>
        <button id="open"><i data-i="FolderOpen"></i>배치안 불러오기</button>
      </div>
    </div>
  </div>
</header>
<main>
  <section id="viewport" aria-label="책상 배치 작업 공간">
    <canvas id="scene" tabindex="0" aria-label="방과 책상 3D 배치도. 책상을 끌어 이동하고 빈 공간을 끌어 시점을 회전해."></canvas>
    <div id="toolbar" class="float" role="group" aria-label="작업 도구">
      <button data-tool="pointer" class="icon on" title="선택 및 회전 (V)" aria-label="선택"><i data-i="MousePointer2"></i></button>
      <button data-tool="pan" class="icon" title="화면 이동 (H)" aria-label="화면 이동"><i data-i="Hand"></i></button>
      <button data-tool="measure" class="icon" title="거리 측정 (M)" aria-label="거리 측정"><i data-i="Ruler"></i></button>
      <i class="divider"></i><button id="plan" class="icon" title="원본 도면에서 면적 확인" aria-label="원본 도면 대조"><i data-i="Image"></i></button>
    </div>
    <button id="axis" aria-label="기본 시점으로 복귀" title="기본 시점으로 복귀"><canvas id="gizmo" width="180" height="180"></canvas></button>
    <div id="toast" role="status" hidden></div>
    <div id="zoombar" class="float">
      <button class="icon" id="out" title="축소" aria-label="축소"><i data-i="Minus"></i></button>
      <button id="percent" title="100%로 확대율 초기화">100%</button>
      <button class="icon" id="in" title="확대" aria-label="확대"><i data-i="Plus"></i></button>
      <i class="divider"></i>
      <button class="icon" id="fit" title="화면에 맞추기 (F)" aria-label="화면에 맞추기"><i data-i="Scan"></i></button>
    </div>
    <div id="tips">
      <span><i data-i="Mouse"></i><b id="dragtip">드래그로 회전</b></span>
      <span><i data-i="Move"></i>우클릭 이동</span>
      <span><i data-i="ZoomIn"></i>휠로 확대·축소</span>
    </div>
    <button class="icon float" id="help" aria-label="사용법" title="사용법 및 단축키"><i data-i="CircleHelp"></i></button>
    <button id="mobileAdd" class="primary" title="책상 추가"><i data-i="Plus"></i>책상 추가</button>
  </section>
  <aside>
    <div id="panel">
      <section class="group catalog">
        <div class="heading"><h1>책상 배치</h1><span class="badge" id="count">20개</span><button class="icon" id="collapse" aria-label="패널 접기"><i data-i="ChevronDown"></i></button></div>
        <div class="item">
          <canvas width="228" height="162" id="preview" aria-hidden="true"></canvas>
          <div><strong>PC 책상</strong><span>1,000 × 800 mm</span></div>
        </div>
        <div class="buttons"><button id="add" class="primary"><i data-i="Plus"></i>책상 추가</button><button id="auto" class="outline"><i data-i="WandSparkles"></i>자동 배치</button></div>
      </section>
      <section class="group selection">
        <div class="heading"><h2>선택한 책상</h2><span id="tag">#08</span><button id="deselect" class="icon" title="선택 해제 (Esc)" aria-label="선택 해제"><i data-i="X"></i></button></div>
        <div id="selectedPanel">
          <div class="buttons tools">
            <button id="rotate" class="outline" title="시계 방향 90° 회전 (R)"><i data-i="RotateCw"></i>회전</button>
            <button id="copy" class="outline" title="복제 (Ctrl+D)"><i data-i="Copy"></i>복제</button>
            <button id="remove" class="outline" title="선택한 책상 삭제 (Del)"><i data-i="Trash2"></i>삭제</button>
          </div>
          <div class="datum"><label for="angle">회전 각도</label><div class="anglebox"><button id="less" title="15° 반시계 방향으로 회전" aria-label="15도 감소"><i data-i="Minus"></i></button><input id="angle" type="number" step="1" inputmode="numeric"><span>°</span><button id="more" title="15° 시계 방향으로 회전" aria-label="15도 증가"><i data-i="Plus"></i></button></div></div>
          <div class="datum"><span>벽까지 거리</span><output id="wall"></output></div>
          <div class="datum"><span>가장 가까운 책상까지</span><output id="neighbor"></output></div>
          <div class="datum" title="책상 뒷면에서 벽, 책상, 출입구 보호 구역까지 비어 있는 깊이"><span>의자 쪽 여유 공간</span><output id="rear"></output></div>
        </div>
        <p class="muted" id="noSelection" hidden>책상을 선택하면 회전, 복제, 삭제하거나 주변 간격을 확인할 수 있어.</p>
      </section>
      <section class="group settings">
        <div class="heading"><h2>보기 설정</h2></div>
        <label class="row"><i data-i="Grid3X3"></i>바닥 격자<input type="checkbox" id="grid" class="toggle"></label>
        <label class="row"><i data-i="RulerDimensionLine"></i>치수 표시<input type="checkbox" id="dims" class="toggle"></label>
        <label class="row"><i data-i="Magnet"></i>격자 맞춤 <small>50 mm</small><input type="checkbox" id="snap" class="toggle"></label>
        <label class="row"><i data-i="Hash"></i>책상 번호<input type="checkbox" id="numbers" class="toggle"></label>
      </section>
      <section class="bottom-tools">
        <button id="options"><i data-i="Settings2"></i>도면 설정</button><i class="divider"></i>
        <button id="reset"><i data-i="Trash2"></i>전체 비우기</button>
      </section>
    </div>
    <div class="summary"><span id="saved"><i data-i="CloudCheck"></i><span>브라우저에 저장됨</span></span><span id="area"></span></div>
  </aside>
</main>
<dialog id="modal"><form id="form">
  <div class="heading"><h2 id="modalTitle"></h2><button class="icon" type="button" id="close" title="닫기" aria-label="닫기"><i data-i="X"></i></button></div>
  <div id="contents"></div>
  <footer><button id="cancel" type="button" class="outline">취소</button><button id="apply" class="primary" type="submit">적용</button></footer>
</form></dialog>
<input id="upload" type="file" accept=".json,application/json" hidden>
<script type="application/json" id="deskplan-room">${safeRoom}</script>
<script src="/deskplan-assets/icons.js"></script>
<script type="module" src="/deskplan-assets/app.mjs"></script>
</body>
</html>`;
}
