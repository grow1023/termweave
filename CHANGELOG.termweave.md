# TermWeave Changelog

TermWeave(herdr web ui 포크)의 변경 기록입니다. 원본 프로젝트의 기록은 `CHANGELOG.md`에 있습니다.
이 파일에는 실제 동작이나 게이트로 확인된 완료 항목만 적습니다. 일부만 끝난 항목은 "남은 일"에 따로 적습니다.

## [0.3.89] - 2026-12-02

- 봇과 동행 채팅에서 첨부한 그림은 그림으로, 다른 파일은 이름으로 보입니다. 채팅 어디에 파일을 끌어 놓아도 첨부되고, 동행 채팅에도 파일을 첨부할 수 있습니다.
- 음성 대화에서 질문이 중간에 끊겨 다시 인식될 때, 음성이 지어낸 답을 말하던 문제를 고쳤습니다. 이제 Claude가 실제로 한 답만 말합니다.
- 채팅 세션 봇의 채팅에서도 말하기 버튼으로 봇과 말로 대화할 수 있습니다. 말한 내용은 봇에게 메시지로 전달되고 답을 소리로 들려줍니다.

## [0.3.88] - 2026-12-02

- fix(release): a restart that waits over ten minutes posts one notification
- 봇이나 동행이 일하는 중에는 새 버전으로 다시 시작하지 않고, 모두 쉴 때까지 기다린 뒤 다시 시작합니다.

## [0.3.87] - 2026-12-02

- 봇이 답하기 전에 대화가 닫혀 "보냄, 봇이 받기를 기다리는 중"에 멈춘 메시지를 지금 보내기와 수정으로 다시 보낼 수 있습니다.

## [0.3.86] - 2026-12-02

- fix(swarm): swarm add and remove ask the owner; the live-session cap holds when two starts meet
- 동행 창에 승인 카드가 떠 있을 때 입력창이 창 밖으로 밀려나던 문제를 고쳤습니다. 카드 뒤에서 기다리는 메시지에는 카드에 답해야 보내진다는 안내가 보입니다.
- feat(bots): slash menu, sub-agent rows and mail labels in a session bot's chat

## [0.3.85] - 2026-12-02

- fix(bots): images and files attach in a session bot's chat

## [0.3.84] - 2026-12-02

- feat(install): the installer builds the swarm engine; the message box has no sideways bar

## [0.3.83] - 2026-12-01

- feat(bots): the twenty default beasts are redrawn as cute monsters

## [0.3.82] - 2026-12-01

- feat(swarm): swarms, several session bots on one board, run by a Rust engine

## [0.3.81] - 2026-12-01

- feat(bots): three new picture sets, and a picker with one sideways row per set

## [0.3.80] - 2026-12-01

- fix(chat): Send now no longer stops the running work; the message joins the turn at its next step

## [0.3.79] - 2026-12-01

- fix(bots): the picture popup scrolls inside the window, and the ten cute pictures are redrawn

## [0.3.78] - 2026-12-01

- feat(bots): ten cute profile pictures beside the twenty beasts

## [0.3.77] - 2026-12-01

- feat(chat): Edit and Send now on a message that was sent and that the bot has not taken in

## [0.3.76] - 2026-12-01

- 구독 사용량 표시에서 Antigravity 항목을 뺐습니다. Antigravity 약관이 다른 프로그램의 로그인 사용을 계정 정지 사유로 적고 있기 때문입니다. 터미널에서 agy를 쓰는 것은 그대로입니다.

## [0.3.75] - 2026-12-01

- feat(companion): a live spoken conversation with a Gemini key, and Send now and Edit on a waiting message

## [0.3.74] - 2026-11-30

- fix(companion): the browser listens when a Fish Audio key is set, and a waiting card is named

## [0.3.73] - 2026-11-29

- feat(companion): a Korean voice, and the model picker in the composer with models before the first question

## [0.3.72] - 2026-11-29

- feat(companion): answers read aloud by Fish Audio when its key is set

## [0.3.71] - 2026-11-29

- feat(companion): a model and reasoning picker, a microphone the Mac app can open, Fish Audio dictation

## [0.3.70] - 2026-11-28

- feat(companion): a window the owner can resize, and a companion that tutors

## [0.3.69] - 2026-11-28

- feat(companion): actions on approval cards, unasked pre- and post-mortems, and voice

## [0.3.68] - 2026-11-28

- feat(companion): a read-only project companion that knows the terminal in view

## [0.3.67] - 2026-11-28

- feat(bots): Orca's model and reasoning picker for a bot, with each family's newest model only

## [0.3.66] - 2026-11-28

- feat(bots): a terminal bot takes a new model and reasoning effort at once

## [0.3.65] - 2026-11-28

- feat(bots): change a bot's model and reasoning from its chat

## [0.3.64] - 2026-11-27

- fix(bots): the switch to a chat session opens the bot's page, and the sidebar's edge can be dragged

## [0.3.63] - 2026-11-27

- feat: a note for each terminal that its agent and the bots can read, and four fixes found by live runs

## [0.3.62] - 2026-11-27

- feat(bots): a new Claude bot runs as a chat session with its own page, and nine approved card and row changes
- refactor(bots): the Home panel's folder is homepanel, clear of the release gate's home-path check
- fix(test): fixture paths that the release leak scan reads as a home folder

## [0.3.61] - 2026-11-27

- feat: Orca's chat for bots, a terminal-less bot runtime, and a cognitive UX pass over the app
- fix(release): keep the export's preparation record when its tree is cleared
- fix(release): clear the export through its link, so a deleted file leaves the public copy

## [0.3.60] - 2026-11-27

- feat(bots): Orca's bot screens, from its source: home panel, new bot, settings, sidebar

## [0.3.59] - 2026-11-26

- feat(bots): bots look as Orca draws them: mascot pictures, rows, status glyphs, cards

## [0.3.58] - 2026-11-26

- fix(chat): a Claude pane shows its conversation without herdr's Claude hook

## [0.3.57] - 2026-11-26

- feat(bots): a bot manages every terminal, typing into yours only after you approve

## [0.3.56] - 2026-11-25

- feat(bots): a bot opens as a chat with its questions answered in place

## [0.3.55] - 2026-11-25

- feat(sidebar): a bots group at the top of the sidebar

## [0.3.54] - 2026-11-25

- fix(bots): start agents in trusted folders and confirm each prompt started a turn
- feat(bots): bots page to create bots, answer their questions and manage schedules
- feat(bots): bot runtime, worker dispatch, items and schedules on the server

## [0.3.53] - 2026-11-24

- 휴대폰 터미널 입력창이 비었을 때 지우기 키를 누르면 이미 셸로 보낸 글자를 지울 수 있고, 키 막대에도 ⌫ 키가 생겼습니다.

## [0.3.52] - 2026-11-23

- 휴대폰에서 ⋯ 메뉴의 확대·축소 버튼으로 화면 전체 크기를 맥의 Cmd+/Cmd-처럼 바꿀 수 있습니다.

## [0.3.51] - 2026-11-20

- Update checks use far fewer GitHub requests and say when GitHub's rate limit resets.

## [0.3.50] - 2026-11-19

- Every release now carries the Android companion APK, and a stopped release shows a macOS notification.

## [0.3.49] - 2026-11-19

- The Android companion now checks the public GitHub Release for updates, so it stays current without the Mac relay.

## [0.3.48] - 2026-11-19

- 왼쪽 목록에서 프로젝트 폴더를 아래로 끌 때 목록이 너무 빠르게 흘러 덜덜 떨려 보이던 문제를 고쳤습니다. 화면 주사율과 관계없이 일정한 속도로 부드럽게 스크롤됩니다.
- Mac 앱(TermWeave.app)에서 Cmd + / Cmd − / Cmd 0으로 화면을 확대·축소할 수 있습니다. 보기 메뉴에도 추가했고, 고른 배율은 다시 열어도 유지됩니다.

## [0.3.47] - 2026-11-18

- 왼쪽 목록에서 프로젝트 폴더를 끝까지 끌어내릴 때 폴더가 포인터에서 떨어져 덜덜 밀리던 문제를 고쳤습니다.

## [0.3.46] - 2026-11-18

- fix(terminal): draw the shared pty's grid, and settle two devices on the smaller one

## [0.3.45] - 2026-11-16

- 자동 릴리스가 저장소의 공개 범위를 바꾸지 않습니다. 비공개 저장소는 비공개로, 공개 저장소는 공개로 그대로 릴리스됩니다.
- 업데이트를 확인하는 주소를 새 깃허브 저장소로 옮겼습니다. 이전 버전은 새 릴리스를 찾지 못하므로 이번 한 번은 직접 업데이트해야 합니다.
- 원격 PC의 워크스페이스에서도 터미널을 추가하고 순서를 바꿀 수 있습니다. 자체 TermWeave가 실행 중인 PC를 연결했을 때 현황판에 '연결할 수 없음'으로 잘못 표시되던 것도 고쳤습니다.
- 드래그할 때 화면 전체가 위로 밀려 아래가 검게 비던 문제를 고쳤습니다. 워크스페이스 순서를 바꾸려고 아래쪽으로 끌면 목록이 통째로 사라지던 문제도 고쳤습니다.
- 에이전트 현황에 프로젝트별 그래프를 추가했습니다. 대기 중인 세션까지 모두 보이고, 세션을 누르면 그 터미널이 열립니다.

## [0.3.44] - 2026-11-13

- 업데이트 버튼을 누르면 새 버전에서 무엇이 바뀌는지 먼저 보여 줍니다. 내용을 확인한 뒤 '설치하고 다시 시작'을 누르면 업데이트되고, '나중에'를 누르면 그대로 닫힙니다.
- 바이오닉 리딩을 다듬었습니다. 설정에서 굵게 하는 부분(짧게·보통·길게)과 흐림 정도(약하게·보통·강하게)를 고를 수 있고, ⌘⇧E(Windows는 Ctrl+Shift+E)나 명령 팔레트로 바로 켜고 끌 수 있습니다. 라이트 테마와 색이 있는 글자에서도 같은 강도로 보입니다.
- 작업 공간마다 고유한 색이 붙습니다. 지금 열린 작업 공간의 테두리, '현재' 표시, 터미널 위 이름표가 그 색으로 표시되어, 이름을 읽지 않아도 어디에서 작업 중인지 알 수 있습니다. 색은 작업 공간 메뉴에서 바꿀 수 있습니다.
- 휴대폰에서 터미널 탭을 길게 누르면 이름을 바꿀 수 있습니다. PC의 우클릭 이름 변경과 같은 창이 열립니다.

## [0.3.43] - 2026-11-12

- 바이오닉 리딩이 한국어에서도 확실히 보이도록 고쳤습니다. 한글 글꼴은 굵게 해도 차이가 작아서, 이제 단어 앞부분은 굵게, 나머지는 흐리게 표시합니다(예: **바이**오닉 **리딩**은). Claude Code처럼 글자에 색을 입혀 출력하는 프로그램에서도 효과가 나타나도록 함께 고쳤습니다.

## [0.3.42] - 2026-11-12

- 새 버전이 있으면 화면 위쪽 헤더의 '채팅/터미널' 전환 버튼 왼쪽에 'vX.Y.Z으로 업데이트' 버튼이 나타납니다. 누르면 바로 새 버전을 설치하고 다시 시작하며, 진행 중에는 '업데이트 중…'으로 표시됩니다. 최신 버전이면 버튼이 보이지 않습니다. 기존에 헤더 아래에 뜨던 알림 막대는 이 버튼으로 바뀌었습니다.

## [0.3.41] - 2026-11-12

- 설정 › 터미널에 '바이오닉 리딩' 스위치를 추가했습니다. 켜면 실시간으로 나오는 모든 터미널 글자에서 단어 앞부분이 굵게 표시되어 빠르게 훑어 읽을 수 있습니다(예: **안녕**하세요, **rea**ding). 한국어도 적용되고, 글자 색과 화면 배치는 그대로입니다. 화면 표시만 바뀌므로 복사한 글자와 프로그램에 전달되는 내용은 달라지지 않습니다. 켠 뒤에 새로 출력되는 글자부터 적용됩니다.

## [0.3.40] - 2026-11-12

- 다른 분들이 설치한 TermWeave도 새 버전이 나오면 앱 위쪽에 업데이트 알림이 뜹니다. 6시간마다 GitHub 릴리스를 확인하고, '업데이트 보기' → '업데이트 후 재시작' 버튼을 누르면 새 버전을 받아 설치한 뒤 다시 시작합니다. 새 버전이 응답하지 않으면 이전 버전으로 자동으로 되돌립니다. 터미널 세션과 설정은 그대로 유지됩니다. (scripts/install.sh로 설치한 경우에 적용됩니다.)

## [0.3.39] - 2026-11-12

- 터미널 위 탭(예: 'P13 goat-si/goat 저장소 리뷰')을 마우스 오른쪽 버튼으로 누르면 이름 변경 창이 바로 열립니다. 지금 이름이 미리 채워져 있어서 고친 뒤 '이름 바꾸기'를 누르면 됩니다. 사이드바에도 같은 이름이 반영됩니다.

## [0.3.38] - 2026-11-12

- 지금 작업 중인 작업 공간을 강하게 강조합니다. 사이드바에서는 열린 작업 공간 블록 전체를 테두리로 감싸고 '현재' 표시를 붙입니다. 터미널 위 헤더에도 작업 공간 이름이 강조되어 나옵니다. 설정 › 화면 › '현재 작업 공간 강조'에서 끌 수 있습니다.

## [0.3.37] - 2026-11-12

- '에이전트 현황' 맨 위에 '에이전트 연결도'를 추가했습니다. PC → 프로젝트 → P 번호 → 에이전트 순서로 선이 이어지고, 대기 중인 에이전트까지 모두 보입니다. 줄을 누르면 그 터미널이 바로 열립니다.

## [0.3.36] - 2026-11-11

- fix(layout): give the terminal the height at every width

## [0.3.35] - 2026-11-11

- fix(security): close the open CodeQL alerts in shipped code
- fix(appearance): draw Chinese and Japanese in their own fonts

## [0.3.34] - 2026-11-09

- feat(fleet): port GOAT's whole Fleet page: heat, telemetry console, pullable graph

## [0.3.33] - 2026-11-09

- fix(fleet,wait,ws): settle waits on this turn; keep jitter and backoff on wake
- feat(pane-context): wait until a P-number's agent stops working
- fix(ws): jitter reconnects, back off on flaps, retry at once on return
- feat(fleet): show every PC and its agents on one orbit map
- fix(operations): validate Unix socket paths without realpath on sockets
- feat(operations): verify isolated recovery before production activation
- feat(projects): create project folders and preserve live fixes

## [0.3.32] - 2026-11-05

- feat(projects): create and select an empty project folder from the folder browser, including remote PCs.
- fix(layout): preserve existing pane layout and include newly available workspace panes.
- fix(prompt): submit custom Claude plan feedback with Enter.
- fix(codex): retain conversation identity while transient child processes appear and exit.
- fix(mesh): reduce socket identity probe overhead and preserve the roster hook's shared time budget.
- test(updater): avoid repeated macOS Git discovery overhead without changing test deadlines.

## [0.3.31] - 2026-10-31

- feat(mobile): attach photos from the phone's terminal line

## [0.3.30] - 2026-10-31

- feat(mobile): fold the header tools behind one button on phones
- fix(mobile): give the terminal the phone's height
- feat(sidebar): add nested team folders and align split headers

## [0.3.29] - 2026-10-28

- fix(resurrect): keep a failed restore pending and add retry

## [0.3.28] - 2026-10-26

- fix(mobile): send the line when Send is tapped while the IME still composes

## [0.3.27] - 2026-10-23

- fix(resurrect): resume proxied agents through their wrapper, never as plain claude

## [0.3.26] - 2026-10-22

- fix(test): wait for the status event instead of a fixed tick in collector recovery

## [0.3.25] - 2026-10-22

- fix(workspaces): share folder colors through the server and push folder changes live
- fix(windows): accept state files without POSIX modes or uid, add PR triage and Windows CI

## [0.3.24] - 2026-10-22

- feat(install): one-command installer and an AGENTS.md guide so an AI agent can set TermWeave up from the repo

## [0.3.23] - 2026-10-22

- feat(sidebar): pick any folder color with a palette or a HEX code

## [0.3.22] - 2026-10-21

- feat(settings): Aside-style settings with a section nav and search; keep the bell when alerts are blocked

## [0.3.21] - 2026-10-21

- fix(terminal): keep agent text readable in light mode

## [0.3.20] - 2026-10-19

- feat(sidebar): reorder terminals inside one tab by dragging or Move up/down

## [0.3.19] - 2026-10-19

- feat(sidebar): move a terminal to another folder from its menu or by dragging

## [0.3.18] - 2026-10-19

- feat(showcase): add a real-screen feature tour to the README

## [0.3.17] - 2026-10-19

- fix(ownership): pass on expired claims left by a restarted herdr server

## [0.3.16] - 2026-10-19

- fix(ownership): pass an expired claim on only when its owner terminal is gone

## [0.3.15] - 2026-10-19

- feat(appearance): pick custom colors with a Photoshop-style color picker

## [0.3.14] - 2026-10-19

- fix(ux): an ended terminal offers no next step, and two processes starting the claim store could fail

## [0.3.13] - 2026-10-19

- fix(pane-mesh): a reused P-number could be read as the old pane, and the roster's commands failed when copied

## [0.3.12] - 2026-10-19

- fix(server): bound queued pane input and stop a stuck teardown from blocking a pane

## [0.3.11] - 2026-10-19

- fix(terminal): keystrokes could reach a pane other than the selected one
- fix(test): assemble the credential URL fixture at run time
- fix(release): take the unfinished privacy scan out of the export

## [0.3.10] - 2026-10-19

- fix(release): scan the public export for private data before history is written
- fix(mobile): cancel delayed terminal focus when the sidebar or a portal menu is used
- feat(workspaces): drag a workspace with preview displacement and drop settling
- fix(panes): reuse the smallest free pane number and look up pane context by P-number

## [0.3.9] - 2026-10-10

- fix(android): installer status could be forged by another app; harden auto release

## [0.3.8] - 2026-10-09

- fix(android): companion app crashed on launch when scheduling the update check

## [0.3.7] - 2026-10-09

- feat(android): companion APK checks the relay for new versions and installs them

## [0.3.6] - 2026-10-09

- fix: TermWeave name in connect and update notices, and clean git env in auto release

## [0.3.5] - 2026-10-09

- fix: deploys install from a clean checkout of HEAD

## [0.3.4] - 2026-10-09

- feat: phone and browser apply a deployed web app by themselves when idle

## [0.3.3] - 2026-10-09

- feat: the Mac app reloads itself after a deploy once input is idle
- feat: TERMWEAVE_TRUST_LOCAL lets this PC's own direct connections skip the token

## [0.3.2] - 2026-10-09

- feat: live app runs owned releases of this repo and redeploys on every version bump

## [0.3.1] - 2026-10-09

- fix: auto release accepts unchanged values and records every change since the last release
- feat: show which OpenRig seats need a person and why
- fix: public export commits are authored by the GitHub account noreply address
- fix: conventional commit message for public exports

## [0.3.0] - 2026-10-09 (첫 공개 릴리스)

### 2026-10-09

#### Added
- 네이티브 맥 앱 `TermWeave.app`을 추가했습니다. Aside 웹앱 바로가기 대신 WKWebView 창으로 열리고, 로컬 설정 파일의 토큰으로 자동 로그인합니다. 토큰은 앱 파일에 들어가지 않습니다. (`tools/mac-app/`)
- 재부팅 후 에이전트 복원 기능을 추가했습니다. 60초마다 패널별 Claude·Codex 세션 ID를 기록하고, 재부팅 뒤 같은 패널에서 `claude --resume` 또는 `codex resume`을 실행합니다. (`tools/resurrect/`, LaunchAgent `com.voidlight.termweave-resurrect`)
- 실행 중 플러그인을 검사하는 회귀 게이트 `tools/local-fixes/20261009/korean_input_gate.sh`를 추가했습니다. 수정 전 원본에서는 8개 항목이 실패합니다.
- 플러그인을 다시 설치한 뒤 수정 사항을 다시 적용하는 `tools/local-fixes/20261009/apply.sh`와 `plugin-fixes.patch`를 추가했습니다.

#### Changed
- 사이드바 PC 줄의 `+`를 "새 폴더 세션" 만들기로 바꿨습니다. 폴더 선택이 맨 위에 오고, 시작 프로그램의 기본값은 셸입니다.
- 페어링 화면과 알림 아이콘을 TermWeave v2 로고와 이름으로 바꿨습니다. 옛 아이콘 파일도 v2로 교체하고 서비스워커 캐시 이름을 올렸습니다.
- `TermWeave Phone` 앱은 연결에 실패하면 브라우저 대신 TermWeave 앱 창을 엽니다.

#### Fixed
- 네이티브 맥 앱에서 한글이 `ㅎㄱ`처럼 첫 자모만 입력되던 문제를 고쳤습니다. WebKit 한국어 입력기의 교체 입력을 입력창 전후 비교(`imeEdit`)로 처리합니다. 조합 이벤트를 한 번 보면 세션 내내 xterm 경로로 고정되던 동작을 없앴습니다. (PM-20261009-03)
- 한글 바로 뒤의 띄어쓰기가 NBSP(U+00A0)로 셸에 들어가던 문제를 고쳤습니다. WebKit 빠른 타자 시험(키 간격 60·25·12ms, 문장 3개)에서 9/9 문자 단위로 일치합니다. (PM-20261009-04)
- 작은 글자 크기에서 한글 위쪽이 잘리던 문제를 고쳤습니다. 확대된 한글의 글자 크기가 줄 높이를 넘지 않습니다(크기 10: 11px/11px, 크기 13: 15px/15px).

### 2026-10-08

#### Added
- 터미널마다 에이전트 로고를 표시합니다(Claude, Codex, Gemini 등).
- 터미널 "…" 메뉴에 이름 변경과 삭제를 추가했습니다.
- 오픈소스 테마(Catppuccin, Rose Pine 등)와 폰트(D2Coding, JetBrains Mono, Noto Sans KR) 변경 기능을 라이선스와 함께 추가했습니다.
- TermWeave 앱 아이콘과 로고를 적용했습니다. 시안 5개 중 4번(v2)을 선택했습니다.

#### Changed
- 패널 번호를 `%3` 대신 `P3`처럼 전역 번호로 표시합니다.
- 터미널을 지우면 종료 확인 팝업을 띄우고, 확인하면 실제로 종료될 때까지 확인합니다. 왼쪽 사이드바에서도 같습니다.

## 남은 일 (2026-10-09 기준)

- 실제 재부팅 시험으로 에이전트 복원 확인
- P번호로 패널 간 메시지 보내기(현재는 `w1:p1` 형식 주소)
- 전체를 한 번에 "폴더만" 보는 전환
- `herdr-plugin.toml`과 업데이트 안내 문구의 이름·버전 변경
- cmux·herdr 업스트림 자동 반영(개인정보 검사 단계에서 막힘)
- USB 없이 안드로이드 미러링, APK 휴대폰 설치와 LTE 실사용 검증
- Moshi 기능(mosh 방식 연결, 이미지 메모, 음성)
- OpenRig 후속 작업 1건
- 실제 휴대폰에서 모바일 사용성 검증
- 플러그인과 이 저장소의 내용 통합, 그 뒤 GitHub 공개(개인정보 검사와 공개 승인 필요)
