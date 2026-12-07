/**
 * Pulse AI Client Engine - FocusPulse
 * University Project - Team 7
 * Intelligent academic copilot with per-user private chat history,
 * lecture grounding (+ Add Lecture), 3D Flip Flashcards, Practice Quiz Runner,
 * and Focus Reactor integration.
 */

(function () {
  'use strict';

  // State Management
  const state = {
    mode: 'tutor', // 'lecture' | 'tutor' | 'combined'
    activeChatId: null,
    activeDocId: null,
    activeCourseId: 'all',
    // 'course': answers use every file in the selected course's library; 'doc': only the selected file
    sourceScope: 'doc',
    pendingFiles: [], // files chosen in the Add dialog, waiting for "Save to Library"
    chats: [],
    documents: [],
    flashcards: [],
    currentCardIndex: 0,
    quizQuestions: [],
    currentQuizIndex: 0,
    quizScore: 0,
    isGenerating: false
  };

  const DEFAULT_DEMO_LECTURE = {
    id: 'doc_agile_planning_poker',
    title: 'Week 4: Planning Poker & Estimation',
    courseId: 'c1',
    fileName: 'Week4_Planning_Poker.txt',
    slideCount: 8,
    userId: null,
    text: `Agile Software Engineering - Lecture 4: Planning Poker & Estimation
[Slide 1] Overview: Planning Poker is a consensus-based agile estimation technique used to estimate the relative effort or size of user stories in a Product Backlog.
[Slide 2] The Fibonacci Scale: We use modified Fibonacci numbers (1, 2, 3, 5, 8, 13, 21...) because uncertainty increases non-linearly with task size. Relative sizing avoids the illusion of precision that comes with raw hours.
[Slide 3] Rules of Planning Poker: 1. The Product Owner presents a user story and clarifies acceptance criteria. 2. Each team member privately selects a card representing their estimate. 3. All cards are revealed simultaneously to prevent anchoring bias. 4. If estimates diverge widely, the highest and lowest estimators explain their rationale. 5. The team re-votes until consensus is reached.
[Slide 4] Story Points vs Hours: Story points measure three dimensions: Complexity, Effort, and Uncertainty. Hours only measure duration, which varies heavily based on developer seniority.
[Slide 5] FocusPulse Sprint Backlog: FocusPulse user stories S01 through S19 total 72 story points across Sprint 1 (Core Pomodoro) and Sprint 2 (Collaboration & Analytics).
[Slide 6] Velocity & Capacity: Team velocity is the average number of story points completed per sprint. Velocity enables empirical forecasting without micromanagement.
[Slide 7] Scrum Ceremonies: Sprint Planning (What & How), Daily Scrum (15 min sync), Sprint Review (Demonstrating working software), and Sprint Retrospective (Continuous improvement).
[Slide 8] Key Exam Formulas: Velocity = Sum of completed story points in a sprint. Forecast Sprints Needed = Remaining Backlog Points / Historical Velocity.`
  };

  // -------------------------------------------------------------
  // INITIALIZATION & STORAGE
  // -------------------------------------------------------------
  function getCurrentUserId() {
    return typeof Storage !== 'undefined' ? Storage.getCurrentUserId() : 'guest_local';
  }

  function init() {
    updateUserBadge();
    loadDocuments();
    loadChats();
    loadFlashcards();
    loadQuiz();
    populateCourseFilter();
    setupEventListeners();

    // Check if redirected from another page with course query
    const urlParams = new URLSearchParams(window.location.search);
    const courseParam = urlParams.get('course');
    const select = document.getElementById('pulseCourseFilter');
    if (courseParam && select && [...select.options].some(option => option.value === courseParam)) {
      // Opened from a course page: answer from that course's whole library
      state.activeCourseId = courseParam;
      state.sourceScope = 'course';
      select.value = courseParam;
      showLeftPanel('docs');
    }

    renderDocumentsList();
    if (courseParam && urlParams.get('add') === '1') openAddLectureModal();
    renderChatHistory();

    // If no active chat, create default or select first
    if (!state.activeChatId && state.chats.length > 0) {
      selectChat(state.chats[0].id);
    } else if (!state.activeChatId) {
      createNewChat();
    } else {
      renderActiveChatMessages();
    }

    renderFlashcard();
    renderQuiz();
    const summaryDisplay = document.getElementById('pulseSummaryDisplay');
    if (summaryDisplay && !summaryDisplay.innerHTML.trim()) {
      summaryDisplay.textContent = 'Select a lecture and choose a study note format to generate grounded notes.';
    }
  }

  function updateUserBadge() {
    const userLabel = document.getElementById('pulseChatUserLabel');
    if (!userLabel) return;
    const user = typeof Storage !== 'undefined' ? Storage.getCurrentUser() : null;
    const name = user ? (user.name || user.email || 'Student') : 'Guest';
    userLabel.textContent = `${name} · Chats saved`;
  }

  function loadDocuments() {
    try {
      const userId = getCurrentUserId();
      const stored = localStorage.getItem(`focuspulse_ai_documents_${userId}`);
      let docs = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(docs) || docs.length === 0) {
        // Seed default lecture for this user
        docs = [{ ...DEFAULT_DEMO_LECTURE, id: 'doc_' + Date.now(), userId }];
      }
      state.documents = docs;
      saveDocuments();
      const lastActive = localStorage.getItem(`focuspulse_ai_active_doc_${userId}`);
      state.activeDocId = (lastActive && state.documents.some(d => d.id === lastActive))
        ? lastActive
        : (state.documents[0]?.id || null);
    } catch (e) {
      state.documents = [{ ...DEFAULT_DEMO_LECTURE, id: 'doc_' + Date.now(), userId: getCurrentUserId() }];
      state.activeDocId = state.documents[0].id;
    }
  }

  function saveDocuments() {
    try {
      const userId = getCurrentUserId();
      localStorage.setItem(`focuspulse_ai_documents_${userId}`, JSON.stringify(state.documents));
      if (state.activeDocId) {
        localStorage.setItem(`focuspulse_ai_active_doc_${userId}`, state.activeDocId);
      }
    } catch (e) {
      console.error('Error saving documents:', e);
    }
  }

  function loadChats() {
    try {
      const userId = getCurrentUserId();
      const stored = localStorage.getItem(`focuspulse_ai_chats_${userId}`);
      let chats = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(chats)) chats = [];
      // Scope strictly to current user and ensure all messages (user & AI) are preserved
      state.chats = chats.filter(chat => !chat.userId || chat.userId === userId);
      state.chats.forEach(chat => {
        chat.userId = userId;
        if (!Array.isArray(chat.messages)) chat.messages = [];
      });

      if (state.chats.length === 0) {
        createNewChat();
      } else {
        const lastActive = localStorage.getItem(`focuspulse_ai_active_chat_${userId}`);
        state.activeChatId = (lastActive && state.chats.some(c => c.id === lastActive))
          ? lastActive
          : state.chats[0].id;
        saveChats();
      }
    } catch (e) {
      state.chats = [];
      createNewChat();
    }
  }

  function saveChats() {
    try {
      const userId = getCurrentUserId();
      localStorage.setItem(`focuspulse_ai_chats_${userId}`, JSON.stringify(state.chats));
      if (state.activeChatId) {
        localStorage.setItem(`focuspulse_ai_active_chat_${userId}`, state.activeChatId);
      }
    } catch (e) {
      console.error('Error saving chats:', e);
    }
  }

  function loadFlashcards() {
    try {
      const userId = getCurrentUserId();
      const stored = localStorage.getItem(`focuspulse_ai_flashcards_${userId}`);
      state.flashcards = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(state.flashcards) || state.flashcards.length === 0) {
        state.flashcards = [
          { question: 'Why does Planning Poker use a modified Fibonacci sequence?', answer: 'Estimation uncertainty increases non-linearly with user story size. Sizing relatively avoids the illusion of precision that comes with raw hours [Slide 2].', citation: 'Slide 2', mastered: false },
          { question: 'What three dimensions are measured by user story points?', answer: 'Complexity, Effort, and Uncertainty [Slide 4].', citation: 'Slide 4', mastered: false },
          { question: 'Why do team members reveal Planning Poker cards simultaneously?', answer: 'To eliminate anchoring bias from senior developers or strong opinions [Slide 3].', citation: 'Slide 3', mastered: false },
          { question: 'What is the formula for agile team velocity?', answer: 'Sum of accepted story points completed during an iteration [Slide 6].', citation: 'Slide 6', mastered: false }
        ];
      }
    } catch (e) {
      state.flashcards = [];
    }
  }

  function saveFlashcards() {
    try {
      localStorage.setItem(`focuspulse_ai_flashcards_${getCurrentUserId()}`, JSON.stringify(state.flashcards));
    } catch (e) {}
  }

  function loadQuiz() {
    try {
      const userId = getCurrentUserId();
      const stored = localStorage.getItem(`focuspulse_ai_quiz_${userId}`);
      state.quizQuestions = stored ? JSON.parse(stored) : [];
      if (!Array.isArray(state.quizQuestions) || state.quizQuestions.length === 0) {
        state.quizQuestions = [
          {
            question: 'Who owns the Sprint Backlog during an active sprint?',
            options: ['The Product Owner', 'The Development Team', 'The Scrum Master', 'Project Stakeholders'],
            correctIndex: 1,
            explanation: 'The development team manages the sprint backlog to reach the sprint goal agreed during sprint planning.',
            citation: 'Slide 7'
          },
          {
            question: 'Why are Planning Poker cards revealed at the same time?',
            options: ['To speed up the meeting', 'To prevent anchoring bias and groupthink', 'To test poker rules compliance', 'To calculate mathematical variance'],
            correctIndex: 1,
            explanation: 'Simultaneous disclosure ensures all estimators share independent perspectives without being anchored by others.',
            citation: 'Slide 3'
          },
          {
            question: 'If a project has 72 total story points and team velocity is 18 points per sprint, how many sprints are needed?',
            options: ['2 sprints', '4 sprints', '6 sprints', '8 sprints'],
            correctIndex: 1,
            explanation: '72 remaining points / 18 points per sprint = 4 sprints to completion.',
            citation: 'Slide 8'
          }
        ];
      }
    } catch (e) {
      state.quizQuestions = [];
    }
  }

  function saveQuiz() {
    try {
      localStorage.setItem(`focuspulse_ai_quiz_${getCurrentUserId()}`, JSON.stringify(state.quizQuestions));
    } catch (e) {}
  }

  // Populate course dropdown from Storage
  function populateCourseFilter() {
    const selects = [document.getElementById('pulseCourseFilter'), document.getElementById('lectCourse')];
    selects.forEach(select => {
      if (!select) return;
      const isFilter = select.id === 'pulseCourseFilter';
      const previous = select.value;
      select.innerHTML = isFilter ? '<option value="all">All Courses</option>' : '<option value="">No course (keep it on its own)</option>';
      if (window.Courses && typeof window.Courses.getAll === 'function') {
        const courses = window.Courses.getAll(false);
        courses.forEach(c => {
          const opt = document.createElement('option');
          opt.value = c.id;
          opt.textContent = isFilter
            ? `${c.icon || '📚'} ${c.code || c.name}`
            : `${c.icon || '📚'} ${c.name}${c.code ? ` (${c.code})` : ''}`;
          select.appendChild(opt);
        });
      }
      if ([...select.options].some(option => option.value === previous)) select.value = previous;
    });
  }

  // -------------------------------------------------------------
  // COURSE LIBRARIES: every lecture, sheet and reference saved to a course
  // -------------------------------------------------------------
  const KIND_LABELS = { lecture: 'Lecture', sheet: 'Sheet', reference: 'Reference' };

  function courseById(courseId) {
    if (!courseId || !window.Courses || typeof window.Courses.getById !== 'function') return null;
    return window.Courses.getById(courseId) || null;
  }

  function courseLabel(courseId) {
    const course = courseById(courseId);
    return course ? (course.code || course.name) : '';
  }

  // Files saved to a course that no longer exists count as "no course".
  function docCourseId(doc) {
    return courseById(doc?.courseId) ? doc.courseId : '';
  }

  function courseDocs(courseId) {
    return state.documents.filter(doc => docCourseId(doc) === courseId);
  }

  function usingCourseLibrary() {
    return state.activeCourseId !== 'all' && state.sourceScope === 'course';
  }

  // What Pulse AI reads for the next answer, summary, quiz or flashcards.
  function getSources() {
    if (usingCourseLibrary()) return courseDocs(state.activeCourseId);
    const doc = state.documents.find(d => d.id === state.activeDocId);
    return doc ? [doc] : [];
  }

  function sourcesPayload(sources) {
    return sources.slice(0, 60).map(doc => ({
      id: doc.serverDocumentId || null,
      title: doc.title,
      kind: doc.kind || 'lecture',
      text: (doc.text || '').slice(0, 120000)
    }));
  }

  function sourcesTitle(sources) {
    if (usingCourseLibrary()) return `${courseLabel(state.activeCourseId)} course library`;
    return sources[0]?.title || 'Lecture';
  }

  // One document made of the whole library, for the offline samples.
  function combinedSource(sources) {
    if (sources.length <= 1) return sources[0] || null;
    return { title: sourcesTitle(sources), text: sources.map(doc => doc.text || '').join('\n\n'), slideCount: sources.length, courseId: state.activeCourseId };
  }

  function useCourseLibrary(courseId) {
    if (!courseId) return;
    state.activeCourseId = courseId;
    state.sourceScope = 'course';
    const filter = document.getElementById('pulseCourseFilter');
    if (filter) filter.value = courseId;
    renderDocumentsList();
  }

  function showLeftPanel(view) {
    document.querySelectorAll('.pulse-nav-tab').forEach(tab => tab.classList.toggle('active', tab.dataset.view === view));
    const chatSec = document.getElementById('pulseChatHistorySection');
    const docSec = document.getElementById('pulseDocSection');
    if (chatSec) chatSec.style.display = view === 'chats' ? 'block' : 'none';
    if (docSec) docSec.style.display = view === 'chats' ? 'none' : 'block';
  }

  // Removes the server's copy too (the page keeps working if that fails: the file is gone from the library either way).
  function deleteServerCopy(doc) {
    if (!doc?.serverDocumentId) return;
    fetch(`/api/ai/documents/${encodeURIComponent(doc.serverDocumentId)}`, { method: 'DELETE' }).catch(() => {});
  }

  // -------------------------------------------------------------
  // CHAT MANAGEMENT
  // -------------------------------------------------------------
  function createNewChat() {
    const userId = getCurrentUserId();
    const newChat = {
      id: 'chat_' + Date.now(),
      userId,
      title: 'New Study Session',
      courseId: state.activeCourseId !== 'all' ? state.activeCourseId : 'c1',
      docId: state.activeDocId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: []
    };
    state.chats.unshift(newChat);
    state.activeChatId = newChat.id;
    saveChats();
    renderChatHistory();
    renderActiveChatMessages();
  }

  function selectChat(chatId) {
    state.activeChatId = chatId;
    const chat = state.chats.find(c => c.id === chatId);
    if (chat && chat.docId) {
      state.activeDocId = chat.docId;
    }
    saveChats();
    renderChatHistory();
    renderActiveChatMessages();
    updateActiveDocDisplay();
  }

  function deleteChat(chatId, e) {
    if (e) e.stopPropagation();
    state.chats = state.chats.filter(c => c.id !== chatId);
    if (state.activeChatId === chatId) {
      state.activeChatId = state.chats[0]?.id || null;
      if (!state.activeChatId) createNewChat();
    }
    saveChats();
    renderChatHistory();
    renderActiveChatMessages();
    if (window.Utils && window.Utils.showToast) {
      Utils.showToast('Conversation deleted.', 'info');
    }
  }

  function renderChatHistory() {
    const list = document.getElementById('pulseChatHistoryList');
    if (!list) return;

    list.innerHTML = '';
    state.chats.forEach(chat => {
      const item = document.createElement('div');
      item.className = `pulse-chat-item ${chat.id === state.activeChatId ? 'active' : ''}`;
      item.innerHTML = `
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
        <span class="pulse-chat-item-title">${escapeHtml(chat.title)}</span>
        <button class="pulse-chat-item-delete" title="Delete conversation" data-id="${escapeHtml(chat.id)}">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        </button>
      `;
      item.addEventListener('click', () => selectChat(chat.id));
      const delBtn = item.querySelector('.pulse-chat-item-delete');
      delBtn.addEventListener('click', (ev) => deleteChat(chat.id, ev));
      list.appendChild(item);
    });
  }

  function renderActiveChatMessages() {
    const wrap = document.getElementById('pulseMessagesWrap');
    if (!wrap) return;

    wrap.innerHTML = '';
    const currentChat = state.chats.find(c => c.id === state.activeChatId);
    if (!currentChat || currentChat.messages.length === 0) {
      wrap.innerHTML = `
        <div style="text-align:center; padding:3rem 1rem; color:var(--text-muted);">
          <div style="font-size:2rem; margin-bottom:0.5rem;">✦</div>
          <p style="font-weight:600; color:var(--text-primary); margin-bottom:0.25rem;">Pulse AI Academic Copilot</p>
          <p style="font-size:0.85rem; max-width:380px; margin:0 auto;">Ask any concept, click a prompt chip below, or click <strong>+ Add Lecture</strong> to ground answers in your course slides.</p>
        </div>
      `;
      return;
    }

    currentChat.messages.forEach(msg => {
      appendMessageToUI(msg.role, msg.text, false);
    });

    wrap.scrollTop = wrap.scrollHeight;
  }

  function appendMessageToUI(role, text, isStreaming = false) {
    const wrap = document.getElementById('pulseMessagesWrap');
    if (!wrap) return null;

    // Clear empty state banner if present
    if (wrap.querySelector('div[style*="text-align:center"]')) {
      wrap.innerHTML = '';
    }

    const row = document.createElement('div');
    row.className = `pulse-msg-row ${role}`;
    const avatar = role === 'user' ? 'U' : '✨';

    row.innerHTML = `
      <div class="pulse-msg-avatar">${avatar}</div>
      <div class="pulse-msg-bubble">
        <div class="pulse-msg-content">${formatMarkdown(text)}</div>
        ${isStreaming ? '<span class="pulse-typing-cursor"></span>' : ''}
      </div>
    `;

    wrap.appendChild(row);
    wrap.scrollTop = wrap.scrollHeight;
    return row;
  }

  // -------------------------------------------------------------
  // SEND MESSAGE & STREAMING ENGINE
  // -------------------------------------------------------------
  async function sendMessage() {
    if (state.isGenerating) return;
    const input = document.getElementById('pulseMessageInput');
    if (!input) return;

    const text = input.value.trim();
    if (!text) return;

    input.value = '';
    input.style.height = 'auto';

    let currentChat = state.chats.find(c => c.id === state.activeChatId);
    if (!currentChat) {
      createNewChat();
      currentChat = state.chats[0];
    }

    // Set title on first message
    if (currentChat.messages.length <= 1) {
      currentChat.title = text.length > 28 ? text.substring(0, 28) + '...' : text;
      renderChatHistory();
    }

    // Add user message to state and save
    currentChat.messages.push({
      role: 'user',
      text,
      timestamp: new Date().toISOString()
    });
    currentChat.updatedAt = new Date().toISOString();
    appendMessageToUI('user', text);
    saveChats();

    // Prepare AI Placeholder
    state.isGenerating = true;
    const aiBubbleRow = appendMessageToUI('ai', '', true);
    const contentEl = aiBubbleRow.querySelector('.pulse-msg-content');
    const cursorEl = aiBubbleRow.querySelector('.pulse-typing-cursor');

    // The selected course's whole library, or the one selected file
    const sources = getSources();
    const activeDoc = combinedSource(sources);

    let accumulatedText = '';
    try {
      // 1. Try real SSE streaming via the backend server
      accumulatedText = await callStreamingGemini(text, state.mode, sources, (delta) => {
        accumulatedText += delta;
        contentEl.innerHTML = formatMarkdown(accumulatedText);
        const wrap = document.getElementById('pulseMessagesWrap');
        if (wrap) wrap.scrollTop = wrap.scrollHeight;
      }, {
        courseName: usingCourseLibrary() ? (courseById(state.activeCourseId)?.name || '') : '',
        // earlier turns of this conversation (the new question is already the last message)
        history: currentChat.messages.slice(0, -1).slice(-12).map(msg => ({ role: msg.role, text: msg.text }))
      });
    } catch (apiError) {
      if (apiError.fromServer) {
        // The server is running but could not answer (for example Gemini is busy): say what happened,
        // keeping any part of the answer that already arrived. No sample answer here.
        accumulatedText = `${accumulatedText ? accumulatedText + '\n\n' : ''}*⚠️ ${apiError.message}*`;
      } else {
      // 2. Client-side sample answers when the AI server is not running. Say so, so a sample
      //    reply is never mistaken for a real answer to the student's question.
      const offlineNote = '*Offline sample answer: the Pulse AI server is not running, so this reply is a built-in example, not an answer generated for your question.*\n\n';
      accumulatedText = offlineNote;
      accumulatedText = offlineNote + await simulateAcademicStream(text, state.mode, activeDoc, (delta) => {
        accumulatedText += delta;
        contentEl.innerHTML = formatMarkdown(accumulatedText);
        const wrap = document.getElementById('pulseMessagesWrap');
        if (wrap) wrap.scrollTop = wrap.scrollHeight;
      });
      }
    }

    // Clean up cursor
    if (cursorEl) cursorEl.remove();
    contentEl.innerHTML = formatMarkdown(accumulatedText);

    // Save AI response per user
    currentChat.messages.push({
      role: 'ai',
      text: accumulatedText,
      timestamp: new Date().toISOString()
    });
    currentChat.updatedAt = new Date().toISOString();
    saveChats();

    state.isGenerating = false;
  }

  // Stream real responses from the server if running
  async function callStreamingGemini(userPrompt, mode, sources, onChunk, extra = {}) {
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // The file texts go along too, so files added before the server existed (or pasted notes) still ground answers.
      body: JSON.stringify({ message: userPrompt, mode, sources: sourcesPayload(sources), courseName: extra.courseName || '', history: extra.history || [], stream: true })
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => null);
      // A JSON error means our server answered (only the AI step failed); anything else means no AI server.
      throw Object.assign(new Error(problem?.error || `Pulse AI request failed (${response.status}).`), { fromServer: Boolean(problem?.error) });
    }
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '', fullOutput = '';
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() || '';
      for (const event of events) {
        const line = event.split(/\r?\n/).find(item => item.startsWith('data: '));
        if (!line) continue;
        const payload = line.slice(6);
        if (payload === '[DONE]') continue;
        const part = JSON.parse(payload);
        if (part.error) throw Object.assign(new Error(part.error), { fromServer: true });
        if (part.text) {
          fullOutput += part.text;
          onChunk(part.text);
        }
      }
      if (done) break;
    }
    if (!fullOutput) throw new Error('Empty response from AI server.');
    return fullOutput;
  }

  // Intelligent client-side academic simulation engine for local demo/offline
  async function simulateAcademicStream(userPrompt, mode, activeDoc, onChunk) {
    const lower = userPrompt.toLowerCase();
    let reply = '';

    if ((mode === 'lecture' || mode === 'combined') && activeDoc) {
      if (lower.includes('fibonacci') || lower.includes('scale') || lower.includes('poker') || lower.includes('estimate')) {
        reply = `According to **${activeDoc.title}** [Slide 2], modified Fibonacci numbers (1, 2, 3, 5, 8, 13, 21...) are used because estimation uncertainty increases non-linearly with task size.\n\n### Key Principles from Lecture:\n- **Relative sizing** avoids the illusion of precision that comes with raw hour estimates [Slide 2].\n- Story points measure 3 dimensions: **Complexity**, **Effort**, and **Uncertainty** [Slide 4].\n- Team members privately select cards to eliminate anchoring bias, revealing simultaneously [Slide 3].\n\n*Grounded citation: ${activeDoc.title} [Slide 2, Slide 3, Slide 4]*`;
      } else if (lower.includes('agile') || lower.includes('waterfall') || lower.includes('scrum')) {
        reply = `Based on **${activeDoc.title}** [Slide 1, Slide 7]:\n\n1. **Scrum Ceremonies**: Sprint Planning, Daily Scrum (15-min sync), Sprint Review, and Sprint Retrospective [Slide 7].\n2. **Backlog Management**: User stories are prioritized by the Product Owner and estimated collaboratively [Slide 3].\n3. **Sprint Velocity**: Measured as the sum of completed story points per sprint to enable empirical forecasting [Slide 6].\n\n*Reference: ${activeDoc.title} [Slide 1, Slide 6, Slide 7]*`;
      } else if (lower.includes('formula') || lower.includes('exam') || lower.includes('rule') || lower.includes('velocity')) {
        reply = `Here are the core high-yield exam rules and formulas from **${activeDoc.title}** [Slide 8]:\n\n- **Velocity Formula**: Velocity = Sum of completed story points in a sprint [Slide 8].\n- **Forecast Sprints Needed**: Remaining Backlog Points / Historical Velocity [Slide 8].\n- **Simultaneous Card Reveal**: Eliminates seniority bias during story point estimation [Slide 3].\n\n*Citation: [Slide 8] Key Exam Formulas*`;
      } else {
        reply = `Grounded response from **${activeDoc.title}**:\n\nThe lecture emphasizes that user stories should be evaluated on complexity, effort, and uncertainty [Slide 4]. When breaking down backlog items, relative sizing with the Fibonacci scale provides higher estimation accuracy than time-based guessing [Slide 2].\n\nFeel free to ask about specific slides, Planning Poker rules, or velocity forecasting! [Slide 1]`;
      }
    } else if (mode === 'combined' && activeDoc) {
      reply = `### Lecture Anchor\nFrom **${activeDoc.title}** [Slide 2]: Sizing is relative because uncertainty grows non-linearly as scope expands.\n\n### Practical Production Perspective\nIn software engineering teams, using story points instead of hours protects developer estimations from premature deadlines. When unexpected technical debt arises, teams adjust backlog scope rather than sacrificing code quality.\n\n**Actionable Advice**: Try holding Planning Poker sessions where only product requirements are debated, leaving implementation details to task breakdown. [Slide 3]`;
    } else {
      // General Tutor Mode
      if (lower.includes('waterfall') || lower.includes('agile')) {
        reply = `### Agile vs. Waterfall: The Real-World Comparison\n\nImagine you are building a custom vehicle:\n\n- **Waterfall**: You spend 6 months designing every screw, 6 months building the chassis, and 6 months painting. If the client realizes they actually needed a boat at month 18, you have to throw everything out and start over.\n- **Agile**: In sprint 1, you build a functional skateboard. In sprint 2, a scooter. In sprint 3, a bicycle. At every stage, the user has working transport and can guide the design.\n\n**Key Takeaways for Students**:\n1. *Agile values working software over comprehensive documentation.*\n2. *Customer collaboration takes priority over contract negotiation.*\n3. *Responding to change is prioritized over following a rigid plan.*`;
      } else if (lower.includes('fibonacci') || lower.includes('poker')) {
        reply = `### Why do we use Fibonacci in Planning Poker?\n\nConsider holding a 1 kg bag of sugar. If someone adds 50 grams, you can barely feel the difference (1.0 vs 1.05 kg). But if you hold a 20 kg barbell, you can only distinguish a change if someone adds 5 kg!\n\nThis is known in cognitive psychology as **Weber's Law** of Just Noticeable Difference.\n\nIn software engineering:\n- Distinguishing between a **1-point** and **2-point** task is easy.\n- Distinguishing between a **13-point** and **14-point** task is impossible—it's just "big".\n- Hence, the Fibonacci sequence jumps: 1, 2, 3, 5, 8, 13, 21!`;
      } else {
        reply = `### Academic Guidance\n\nGreat question regarding **${escapeHtml(userPrompt)}**!\n\nHere is a structured breakdown to master this concept:\n\n1. **Core Definition**: Break the topic into its foundational axioms before addressing edge cases.\n2. **Practical Application**: Relate the concept to a real software project or study workflow.\n3. **Common Pitfalls**: Watch out for common exam distractors and ambiguous terminology.\n\nWould you like me to generate flashcards or a practice quiz on this topic?`;
      }
    }

    // Stream out chunks with smooth realistic delays
    const words = reply.split(' ');
    let out = '';
    for (let i = 0; i < words.length; i += 3) {
      const chunk = words.slice(i, i + 3).join(' ') + ' ';
      out += chunk;
      onChunk(chunk);
      await new Promise(r => setTimeout(r, 35));
    }
    return out.trim();
  }

  // -------------------------------------------------------------
  // DOCUMENT LIBRARY & OUTLINE
  // -------------------------------------------------------------
  const DOC_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>';

  function courseOptionsHtml(selectedId) {
    const courses = window.Courses && typeof window.Courses.getAll === 'function' ? window.Courses.getAll(false) : [];
    return `<option value="">No course</option>${courses.map(c =>
      `<option value="${escapeHtml(c.id)}" ${c.id === selectedId ? 'selected' : ''}>${escapeHtml(c.code || c.name)}</option>`).join('')}`;
  }

  function docItemHtml(doc) {
    const active = !usingCourseLibrary() && doc.id === state.activeDocId;
    const kind = KIND_LABELS[doc.kind] || 'Lecture';
    return `
      <div class="pulse-doc-item ${active ? 'active' : ''}" data-doc-id="${escapeHtml(doc.id)}">
        <div class="pulse-doc-icon">${DOC_ICON}</div>
        <div class="pulse-doc-meta" style="flex:1; overflow:hidden;">
          <div class="pulse-doc-name" title="${escapeHtml(doc.fileName || doc.title)}" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(doc.title)}</div>
          <div class="pulse-doc-sub"><span class="pulse-kind-tag kind-${escapeHtml(doc.kind || 'lecture')}">${kind}</span> ${escapeHtml(doc.slideCount || 1)} slides</div>
          <label class="pulse-doc-course">
            <span class="sr-only">Course library for ${escapeHtml(doc.title)}</span>
            <select data-doc-course="${escapeHtml(doc.id)}" aria-label="Course library for ${escapeHtml(doc.title)}">${courseOptionsHtml(docCourseId(doc))}</select>
          </label>
        </div>
        <button class="pulse-doc-delete" title="Remove from library" aria-label="Remove ${escapeHtml(doc.title)} from the library" data-id="${escapeHtml(doc.id)}" style="background:none; border:none; color:var(--text-muted); cursor:pointer; padding:4px 6px; border-radius:4px;">✕</button>
      </div>`;
  }

  function renderDocumentsList() {
    const list = document.getElementById('pulseDocList');
    const header = document.getElementById('pulseLibraryHeader');
    if (!list) return;

    if (state.activeCourseId !== 'all') {
      // One course: its library, which Pulse AI can use as a whole
      const docs = courseDocs(state.activeCourseId);
      const name = escapeHtml(courseLabel(state.activeCourseId) || 'This course');
      if (header) {
        header.innerHTML = docs.length
          ? `<div class="pulse-library-title">📚 ${name} library · ${docs.length} file${docs.length === 1 ? '' : 's'}</div>
             ${usingCourseLibrary()
               ? '<p class="pulse-library-note">Pulse AI answers from <strong>all</strong> of these files. Click one file to focus on it only.</p>'
               : '<button type="button" class="btn btn-sm btn-secondary pulse-library-use" data-use-course>Use all files for answers</button>'}`
          : `<div class="pulse-library-title">📚 ${name} library is empty</div>
             <p class="pulse-library-note">Add this course's lectures and sheets once, and Pulse AI will use them every time you pick ${name}.</p>`;
      }
      list.innerHTML = docs.map(docItemHtml).join('');
    } else {
      // All courses: every file, grouped by course
      if (header) header.innerHTML = '<p class="pulse-library-note">Pick a course above to let Pulse AI answer from that course\'s whole library.</p>';
      const groups = new Map();
      state.documents.forEach(doc => {
        const key = docCourseId(doc);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(doc);
      });
      const ordered = [...groups.entries()].sort(([a], [b]) => (a === '') - (b === '') || courseLabel(a).localeCompare(courseLabel(b)));
      list.innerHTML = ordered.map(([courseId, docs]) => `
        <div class="pulse-library-group">${courseId
          ? `<button type="button" class="pulse-library-group-title" data-open-course="${escapeHtml(courseId)}" title="Use this course's library">${escapeHtml(courseLabel(courseId))} · ${docs.length}</button>`
          : `<span class="pulse-library-group-title is-plain">Not in a course · ${docs.length}</span>`}</div>
        ${docs.map(docItemHtml).join('')}`).join('');
    }

    updateActiveDocDisplay();
  }

  function selectDocument(docId) {
    state.activeDocId = docId;
    state.sourceScope = 'doc'; // focus on this one file
    saveDocuments();
    renderDocumentsList();
    renderSummary('quick');
  }

  function moveDocumentToCourse(docId, courseId) {
    const doc = state.documents.find(d => d.id === docId);
    if (!doc) return;
    doc.courseId = courseId;
    saveDocuments();
    renderDocumentsList();
    if (window.Utils && window.Utils.showToast) {
      Utils.showToast(courseId ? `"${doc.title}" is now in the ${courseLabel(courseId)} library.` : `"${doc.title}" is no longer in a course library.`, 'success');
    }
  }

  function deleteDocument(docId) {
    const doc = state.documents.find(d => d.id === docId);
    if (!doc) return;
    if (!confirm(`Remove "${doc.title}" from your library? Pulse AI will stop using it.`)) return;
    state.documents = state.documents.filter(d => d.id !== docId);
    deleteServerCopy(doc);
    if (state.activeDocId === docId) {
      state.activeDocId = state.documents[0]?.id || null;
    }
    saveDocuments();
    renderDocumentsList();
    if (window.Utils && window.Utils.showToast) {
      Utils.showToast('File removed from the library.', 'info');
    }
  }

  function updateActiveDocDisplay() {
    const badge = document.getElementById('pulseActiveDocBadge');
    if (!badge) return;
    const fileIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
    const shorten = text => (text.length > 25 ? `${text.substring(0, 25)}...` : text);

    if (usingCourseLibrary()) {
      const count = courseDocs(state.activeCourseId).length;
      const name = courseLabel(state.activeCourseId);
      badge.classList.toggle('has-doc', count > 0);
      badge.title = count ? `Pulse AI answers from all ${count} files in the ${name} library` : `The ${name} library is empty: add lectures and sheets`;
      badge.innerHTML = count
        ? `<span aria-hidden="true">📚</span><span>${escapeHtml(shorten(name))} library · ${count} file${count === 1 ? '' : 's'}</span>`
        : `<span aria-hidden="true">📚</span><span>${escapeHtml(shorten(name))} library is empty</span>`;
      return;
    }

    const activeDoc = state.documents.find(d => d.id === state.activeDocId);
    if (activeDoc) {
      badge.classList.add('has-doc');
      badge.title = activeDoc.title;
      badge.innerHTML = `${fileIcon}<span>${escapeHtml(shorten(activeDoc.title))}</span>`;
    } else {
      badge.classList.remove('has-doc');
      badge.title = '';
      badge.innerHTML = `<span>No document attached</span>`;
    }
  }

  // -------------------------------------------------------------
  // + ADD LECTURE MODAL & INGESTION
  // -------------------------------------------------------------
  function openAddLectureModal() {
    const modal = document.getElementById('addLectureModal');
    if (!modal) return;
    populateCourseFilter();
    // New material goes to the course that is selected (if any)
    const courseSelect = document.getElementById('lectCourse');
    if (courseSelect) courseSelect.value = state.activeCourseId !== 'all' && courseById(state.activeCourseId) ? state.activeCourseId : '';
    Utils.openModal('addLectureModal');
  }

  // After files are saved: show them, and answer from their course's library from now on.
  function onDocumentsAdded(docs, courseId) {
    if (!docs.length) return;
    state.documents.unshift(...docs);
    state.activeDocId = docs[0].id;
    if (courseId) {
      useCourseLibrary(courseId); // also re-renders the list
    } else {
      state.sourceScope = 'doc';
      renderDocumentsList();
    }
    saveDocuments();
    showLeftPanel('docs');

    // Automatically switch to Lecture Mode so answers ground in the material
    const lecturePill = document.querySelector('.pulse-mode-pill[data-mode="lecture"]');
    if (lecturePill && !lecturePill.classList.contains('active')) lecturePill.click();

    if (window.Utils && window.Utils.showToast) {
      const where = courseId ? ` to the ${courseLabel(courseId)} library` : '';
      Utils.showToast(docs.length === 1 ? `Added "${docs[0].title}"${where}.` : `Added ${docs.length} files${where}.`, 'success');
    }
  }

  function closeAddLectureModal() {
    const modal = document.getElementById('addLectureModal');
    if (modal) Utils.closeModal('addLectureModal');
  }

  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file);
    });
  }

  async function handleAddLectureSubmit() {
    const activeTab = document.getElementById('tabAddLectPaste')?.classList.contains('active') ? 'paste' : 'file';
    const courseId = document.getElementById('lectCourse')?.value || '';
    const kind = document.getElementById('lectKind')?.value || 'lecture';

    if (activeTab === 'paste') {
      const titleInput = document.getElementById('lectPasteTitle');
      const contentInput = document.getElementById('lectPasteContent');
      const slidesInput = document.getElementById('lectPasteSlides');

      const title = titleInput?.value.trim();
      const content = contentInput?.value.trim();
      const slideCount = parseInt(slidesInput?.value, 10) || 8;

      if (!title) {
        if (window.Utils) Utils.showToast('Please enter a title.', 'warning');
        titleInput?.focus();
        return;
      }
      if (!content) {
        if (window.Utils) Utils.showToast('Please paste or write the notes.', 'warning');
        contentInput?.focus();
        return;
      }

      const doc = {
        id: 'doc_' + Date.now(),
        title,
        courseId,
        kind,
        fileName: title + '.txt',
        slideCount,
        text: content,
        userId: getCurrentUserId(),
        createdAt: new Date().toISOString()
      };

      closeAddLectureModal();
      if (titleInput) titleInput.value = '';
      if (contentInput) contentInput.value = '';
      onDocumentsAdded([doc], courseId);
    } else {
      // File upload panel: every chosen file goes to the same course library, one after another
      const files = [...state.pendingFiles];
      if (!files.length) {
        if (window.Utils) Utils.showToast('Please choose a file first.', 'warning');
        return;
      }
      if (state.isUploading) return; // already working on it
      setUploadBusy(true, files[0]);
      const added = [];
      const failed = [];
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        const progress = { file, index, total: files.length };
        setUploadStage({ ...progress, percent: 0 });
        const result = await handleFileUpload(file, stage => setUploadStage({ ...stage, ...progress }), { courseId, kind });
        if (result.ok) added.push(result.doc);
        else failed.push({ file, message: result.message });
      }
      setUploadBusy(false);
      onDocumentsAdded(added, courseId);

      // Files that worked are forgotten (so they are not added twice); failed ones stay for another try.
      state.pendingFiles = failed.map(item => item.file);
      document.getElementById('modalLectFileInput').value = '';
      renderPendingFiles();
      if (!failed.length) {
        closeAddLectureModal();
      } else {
        setUploadStage({ error: failed.length === 1 && files.length === 1
          ? failed[0].message
          : failed.map(item => `${item.file.name}: ${item.message}`).join('\n') });
      }
    }
  }

  // The list of chosen files under the drop zone
  function renderPendingFiles() {
    const info = document.getElementById('fileSelectedInfo');
    const list = document.getElementById('fileSelectedList');
    if (!info || !list) return;
    info.style.display = state.pendingFiles.length ? 'block' : 'none';
    list.innerHTML = state.pendingFiles.map((file, index) => `
      <li>
        <span class="pulse-file-name">${escapeHtml(file.name)}</span>
        <span class="pulse-file-size">(${Math.max(1, Math.round(file.size / 1024))} KB)</span>
        <button type="button" class="pulse-file-remove" data-remove-file="${index}" aria-label="Remove ${escapeHtml(file.name)}">✕</button>
      </li>`).join('');
  }

  function addPendingFiles(fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const known = new Set(state.pendingFiles.map(file => `${file.name}|${file.size}`));
    files.forEach(file => {
      const key = `${file.name}|${file.size}`;
      if (!known.has(key)) { state.pendingFiles.push(file); known.add(key); }
    });
    const uploadStatus = document.getElementById('pulseUploadStatus');
    if (uploadStatus) { uploadStatus.textContent = ''; uploadStatus.classList.remove('is-error'); }
    renderPendingFiles();
  }

  // ---- Upload feedback in the "Add Lecture Material" dialog ----
  function setUploadBusy(busy, file) {
    state.isUploading = busy;
    const modal = document.getElementById('addLectureModal');
    const submit = document.getElementById('btnSubmitAddLect');
    if (modal) modal.dataset.busy = busy ? 'true' : 'false'; // keeps Escape / outside click from closing it
    ['btnCancelAddLect', 'btnCloseAddLectModal', 'tabAddLectPaste', 'tabAddLectFile', 'lectCourse', 'lectKind'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = busy;
    });
    if (submit) {
      submit.disabled = busy;
      if (!busy) submit.textContent = 'Save to Library';
    }
    if (busy) {
      setUploadStage({ percent: 0, file });
    } else {
      const bar = document.getElementById('pulseUploadProgress');
      if (bar) bar.hidden = true;
      const status = document.getElementById('pulseUploadStatus');
      if (status) { status.textContent = ''; status.classList.remove('is-error'); }
    }
  }

  // stage: { percent } while sending, { reading: true } while the server reads it, { error } on failure
  function setUploadStage(stage) {
    const submit = document.getElementById('btnSubmitAddLect');
    const bar = document.getElementById('pulseUploadProgress');
    const fill = bar?.querySelector('span');
    const status = document.getElementById('pulseUploadStatus');
    if (stage.file) state.uploadingFile = stage.file;
    const file = state.uploadingFile;
    const isPdf = /\.pdf$/i.test(file?.name || '');

    if (stage.error) {
      if (bar) bar.hidden = true;
      if (status) { status.textContent = stage.error; status.classList.add('is-error'); }
      return;
    }
    if (status) status.classList.remove('is-error');
    if (bar) bar.hidden = false;

    let label;
    let detail;
    // "2/5 " when several files are uploaded one after another
    const count = stage.total > 1 ? `${stage.index + 1}/${stage.total} ` : '';
    if (stage.reading) {
      bar?.classList.add('is-indeterminate');
      if (fill) fill.style.width = '';
      label = isPdf ? `Reading PDF ${count}…` : `Reading file ${count}…`;
      detail = isPdf
        ? `Pulse AI is reading "${file.name}". Large PDFs can take up to a minute.`
        : `Reading "${file.name}"…`;
    } else {
      const percent = Math.round((stage.percent || 0) * 100);
      bar?.classList.remove('is-indeterminate');
      if (fill) fill.style.width = `${percent}%`;
      label = `Uploading ${count}${percent}%`;
      detail = `Uploading "${file?.name || 'file'}"…`;
    }
    if (submit) {
      submit.innerHTML = '<span class="pulse-btn-spinner" aria-hidden="true"></span>';
      submit.append(label);
    }
    if (status) status.textContent = detail;
  }

  // Sends the file with upload progress (fetch cannot report it). Resolves with the server's answer;
  // rejects only when no server could be reached at all.
  function uploadLectureFile(form, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/ai/upload');
      xhr.timeout = 180000;
      xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
      xhr.upload.onload = () => onProgress(1);
      xhr.onload = () => {
        let json = null;
        try { json = JSON.parse(xhr.responseText); } catch { /* not JSON: no AI server here */ }
        resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json });
      };
      xhr.onerror = () => reject(new Error('No server'));
      xhr.ontimeout = () => resolve({ ok: false, status: 0, json: { error: 'The upload took too long. Check your connection and try again.' } });
      xhr.send(form);
    });
  }

  // Same limits as server/ai.js (multer 10 MB, TEXT_TYPES + .docx + .pdf)
  const MAX_LECTURE_FILE_BYTES = 10 * 1024 * 1024;
  const PLAIN_TEXT_TYPES = ['.txt', '.md', '.json', '.csv'];
  const LECTURE_FILE_TYPES = [...PLAIN_TEXT_TYPES, '.docx', '.pdf'];

  // Reads one file into a library document: { ok: true, doc } or { ok: false, message }. It does not change the page.
  async function handleFileUpload(file, onStage = () => {}, { courseId = '', kind = 'lecture' } = {}) {
    if (!file) return { ok: false, message: 'Choose a file first.' };
    const extension = (file.name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
    if (!LECTURE_FILE_TYPES.includes(extension)) {
      return { ok: false, message: 'Use a TXT, Markdown, JSON, CSV, DOCX or PDF file.' };
    }
    if (file.size > MAX_LECTURE_FILE_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      return { ok: false, message: `This file is ${sizeMb} MB. The limit is 10 MB: split it or compress it, then try again.` };
    }

    try {
      // Try server upload first
      const form = new FormData();
      form.append('file', file);
      form.append('courseId', courseId);
      form.append('kind', kind);

      let doc;
      try {
        const response = await uploadLectureFile(form, fraction => {
          // Sending is done: the server now reads the file (for a PDF, Gemini does)
          onStage(fraction >= 1 ? { reading: true } : { percent: fraction });
        });
        if (response.ok && response.json?.document) {
          const result = response.json;
          doc = { ...result.document, id: result.document.id, serverDocumentId: result.document.id, courseId, kind, userId: getCurrentUserId() };
        } else if (response.json?.error) {
          // The server answered but could not use the file: say why instead of guessing.
          throw new Error(response.json.error);
        }
      } catch (err) {
        if (err.message !== 'No server') throw err;
        // No server: read the file in the browser below
      }

      // If server didn't handle, read client-side
      if (!doc) {
        // Only plain-text files can be read in the browser; PDF and Word files need the server.
        if (!PLAIN_TEXT_TYPES.includes(extension)) {
          throw new Error('PDF and Word files can only be read when the FocusPulse server is running (npm start). Without it, use a .txt or .md file, or paste the text under "Paste Lecture Notes".');
        }
        onStage({ reading: true });
        const text = await readFileAsText(file);
        doc = {
          id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title: file.name.replace(/\.[^/.]+$/, ''),
          courseId,
          kind,
          fileName: file.name,
          slideCount: Math.max(1, Math.round(text.length / 400)),
          text,
          userId: getCurrentUserId(),
          createdAt: new Date().toISOString()
        };
      }

      return { ok: true, doc };
    } catch (error) {
      return { ok: false, message: error.message || 'Could not read this file.' };
    }
  }

  // -------------------------------------------------------------
  // STUDY SUMMARIES GENERATOR
  // -------------------------------------------------------------
  function renderSummary(type = 'quick') {
    const display = document.getElementById('pulseSummaryDisplay');
    if (!display) return;
    const sources = getSources();
    const activeDoc = combinedSource(sources);
    if (!activeDoc) {
      display.textContent = usingCourseLibrary()
        ? 'This course library is empty. Add its lectures and sheets to create study notes from them.'
        : 'Add a readable lecture note to create study materials grounded in your course content.';
      return;
    }

    display.innerHTML = `<div style="color:var(--text-muted); font-size:0.85rem;">Generating summary notes from ${sources.length > 1 ? `all ${sources.length} files in this course library` : 'this lecture'}…</div>`;

    fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'summary', summaryType: type, sources: sourcesPayload(sources), courseName: usingCourseLibrary() ? (courseById(state.activeCourseId)?.name || '') : '' })
    })
      .then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw Object.assign(new Error(result.error || `Request failed (${response.status}).`), { fromServer: Boolean(result.error) });
        return result;
      })
      .then(result => {
        display.innerHTML = formatMarkdown(result.content || 'No summary available.');
      })
      .catch(error => {
        if (error.fromServer) {
          // The server is running but could not make the summary: say so instead of showing a sample.
          display.innerHTML = formatMarkdown(`*⚠️ ${error.message}*`);
          return;
        }
        // Client-side academic summary generator
        let summaryContent = '';
        if (type === 'quick') {
          summaryContent = `### ⚡ Quick High-Yield Summary: ${activeDoc.title}\n\n- **Primary Purpose**: Consensus-driven relative sizing of backlog items using Fibonacci sequence [Slide 1, 2].\n- **Core Metrics**: Story points evaluate complexity, effort, and uncertainty [Slide 4].\n- **Key Mechanism**: Simultaneous card disclosure prevents anchoring bias and promotes independent estimation [Slide 3].`;
        } else if (type === 'detailed') {
          summaryContent = `### 📋 Detailed Lecture Notes: ${activeDoc.title}\n\n#### 1. Estimation Foundation\nTraditional software estimation often fails due to time-based false precision. Agile replaces hours with relative points based on modified Fibonacci numbers (1, 2, 3, 5, 8, 13, 21) [Slide 2].\n\n#### 2. Planning Poker Workflow\n1. Product Owner reads user story and acceptance criteria [Slide 3].\n2. Developers evaluate scope privately.\n3. Cards revealed simultaneously.\n4. Outliers discuss rationale.\n5. Re-vote until consensus is achieved.\n\n#### 3. Empirical Velocity\nVelocity = sum of accepted points per sprint. It reflects team capacity and enables dependable release forecasting [Slide 6].`;
        } else if (type === 'exam') {
          summaryContent = `### 🎯 Exam Cheat Sheet: ${activeDoc.title}\n\n| Concept | Exam Definition | Slide |\n|---|---|---|\n| Story Point | Unit of relative sizing (Complexity + Effort + Uncertainty) | Slide 4 |\n| Velocity | Accepted points completed per sprint | Slide 6 |\n| Anchoring Bias | When senior members influence others before estimation | Slide 3 |\n| Fibonacci | Sizing sequence reflecting non-linear uncertainty | Slide 2 |`;
        } else {
          summaryContent = `### 📑 By Section Outline: ${activeDoc.title}\n\n- **Section 1 (Slides 1-3)**: Agile Estimation Principles & Planning Poker Rules\n- **Section 2 (Slides 4-5)**: Story Points vs Duration & FocusPulse Backlog\n- **Section 3 (Slides 6-8)**: Velocity Tracking, Forecasting Formulas, & Scrum Review`;
        }
        display.innerHTML = formatMarkdown('*Offline sample: Pulse AI could not reach the server, so this is a built-in example, not a summary of your lecture.*\n\n' + summaryContent);
      });
  }

  // -------------------------------------------------------------
  // 3D FLIP FLASHCARDS RUNNER
  // -------------------------------------------------------------
  function renderFlashcard() {
    if (!state.flashcards.length) {
      const front = document.getElementById('pulseCardFrontText');
      if (front) front.textContent = 'Generate flashcards from your selected lecture.';
      const back = document.getElementById('pulseCardBackText');
      if (back) back.textContent = 'Generated answers will appear here.';
      const count = document.getElementById('pulseCardCounter');
      if (count) count.textContent = '0 cards';
      return;
    }
    const card = state.flashcards[state.currentCardIndex];
    if (!card) return;

    const frontText = document.getElementById('pulseCardFrontText');
    const backText = document.getElementById('pulseCardBackText');
    const metaFront = document.getElementById('pulseCardMetaFront');
    const metaBack = document.getElementById('pulseCardMetaBack');
    const cardEl = document.getElementById('pulseFlipCard');
    const countEl = document.getElementById('pulseCardCounter');
    const masteredBtn = document.getElementById('btnMarkMastered');

    if (cardEl) cardEl.classList.remove('is-flipped');
    if (frontText) frontText.textContent = card.question;
    if (backText) backText.textContent = card.answer;
    if (metaFront) metaFront.textContent = `Card ${state.currentCardIndex + 1} of ${state.flashcards.length}`;
    if (metaBack) metaBack.textContent = `Citation: ${card.citation || 'Lecture Slides'}`;
    if (countEl) countEl.textContent = `${state.currentCardIndex + 1} / ${state.flashcards.length}`;

    if (masteredBtn) {
      if (card.mastered) {
        masteredBtn.classList.add('mastered');
        masteredBtn.textContent = '✓ Mastered';
      } else {
        masteredBtn.classList.remove('mastered');
        masteredBtn.textContent = 'Mark Mastered';
      }
    }
  }

  function nextFlashcard() {
    if (!state.flashcards.length) return;
    state.currentCardIndex = (state.currentCardIndex + 1) % state.flashcards.length;
    renderFlashcard();
  }

  function prevFlashcard() {
    if (!state.flashcards.length) return;
    state.currentCardIndex = (state.currentCardIndex - 1 + state.flashcards.length) % state.flashcards.length;
    renderFlashcard();
  }

  function toggleFlipCard() {
    const cardEl = document.getElementById('pulseFlipCard');
    if (cardEl) cardEl.classList.toggle('is-flipped');
  }

  function toggleMastered() {
    const card = state.flashcards[state.currentCardIndex];
    if (card) {
      card.mastered = !card.mastered;
      saveFlashcards();
      renderFlashcard();
      if (card.mastered && window.Utils && window.Utils.showToast) {
        Utils.showToast('Card marked as mastered! 🌟', 'success');
      }
    }
  }

  async function generateStudyTool(type) {
    const sources = getSources();
    const activeDoc = combinedSource(sources);
    const status = document.getElementById(type === 'quiz' ? 'pulseQuizQuestion' : 'pulseCardFrontText');
    if (!activeDoc) {
      if (status) status.textContent = usingCourseLibrary()
        ? 'This course library is empty. Add its lectures and sheets first.'
        : 'Add and select a readable lecture first.';
      return;
    }
    if (status) status.textContent = sources.length > 1 ? `Creating study material from ${sources.length} course files…` : 'Creating study material…';

    try {
      const response = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, sources: sourcesPayload(sources), courseName: usingCourseLibrary() ? (courseById(state.activeCourseId)?.name || '') : '' })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(result.error || 'Server generate failed'), { fromServer: Boolean(result.error) });

      if (type === 'quiz') {
        state.quizQuestions = result.quiz;
        state.currentQuizIndex = 0;
        state.quizScore = 0;
        saveQuiz();
        renderQuiz();
      } else {
        state.flashcards = result.flashcards.map(card => ({ ...card, mastered: false }));
        state.currentCardIndex = 0;
        saveFlashcards();
        renderFlashcard();
      }
    } catch (e) {
      if (e.fromServer) {
        // The server is running but could not make them: report it and keep the current set.
        if (status) status.textContent = e.message;
        if (window.Utils && window.Utils.showToast) Utils.showToast(e.message, 'error', 6000);
        return;
      }
      // Local fallback flashcards/quiz generation from activeDoc when there is no AI server: say they are samples
      if (window.Utils && window.Utils.showToast) {
        Utils.showToast(`Pulse AI server is not running. Showing built-in sample ${type === 'quiz' ? 'questions' : 'flashcards'}, not ones made from your lecture.`, 'warning', 6000);
      }
      if (type === 'quiz') {
        state.quizQuestions = [
          { question: `What is the key estimation metric described in ${activeDoc.title}?`, options: ['Story points measuring complexity, effort, uncertainty', 'Calendar hours per developer', 'Lines of code generated', 'Function point counts'], correctIndex: 0, explanation: 'Story points evaluate relative scope rather than calendar duration.', citation: 'Slide 4' },
          { question: 'Why are planning cards revealed simultaneously?', options: ['To speed up daily standup', 'To prevent cognitive anchoring bias', 'To comply with team rules', 'To check variance'], correctIndex: 1, explanation: 'Simultaneous disclosure preserves independent sizing.', citation: 'Slide 3' },
          { question: 'What does velocity measure in Scrum?', options: ['Developer typing speed', 'Number of completed story points per sprint', 'Hours worked per week', 'Bugs resolved per month'], correctIndex: 1, explanation: 'Velocity is the empirical sum of completed points per iteration.', citation: 'Slide 6' }
        ];
        state.currentQuizIndex = 0;
        state.quizScore = 0;
        saveQuiz();
        renderQuiz();
      } else {
        state.flashcards = [
          { question: `What core methodology is covered in ${activeDoc.title}?`, answer: 'Agile relative sizing using modified Fibonacci sequence [Slide 2].', citation: 'Slide 2', mastered: false },
          { question: 'What is anchoring bias in team estimation?', answer: 'When an initial high or low estimate from an influential member biases subsequent estimates [Slide 3].', citation: 'Slide 3', mastered: false },
          { question: 'How is sprint forecasting calculated?', answer: 'Remaining backlog points divided by team velocity [Slide 8].', citation: 'Slide 8', mastered: false }
        ];
        state.currentCardIndex = 0;
        saveFlashcards();
        renderFlashcard();
      }
    }
  }

  // -------------------------------------------------------------
  // PRACTICE QUIZ RUNNER
  // -------------------------------------------------------------
  function renderQuiz() {
    if (!state.quizQuestions.length) {
      const question = document.getElementById('pulseQuizQuestion');
      if (question) question.textContent = 'Generate a quiz from your selected lecture to begin.';
      const options = document.getElementById('pulseQuizOptions');
      if (options) options.innerHTML = '';
      const meta = document.getElementById('pulseQuizMeta');
      if (meta) meta.textContent = 'No quiz generated';
      return;
    }
    const q = state.quizQuestions[state.currentQuizIndex];
    if (!q) return;

    const qTitle = document.getElementById('pulseQuizQuestion');
    const optContainer = document.getElementById('pulseQuizOptions');
    const metaEl = document.getElementById('pulseQuizMeta');
    const feedbackEl = document.getElementById('pulseQuizFeedback');

    if (metaEl) metaEl.textContent = `Question ${state.currentQuizIndex + 1} of ${state.quizQuestions.length}`;
    if (qTitle) qTitle.textContent = q.question;
    if (feedbackEl) {
      feedbackEl.style.display = 'none';
      feedbackEl.innerHTML = '';
    }

    if (optContainer) {
      optContainer.innerHTML = '';
      const letters = ['A', 'B', 'C', 'D'];
      q.options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.className = 'pulse-quiz-option';
        btn.innerHTML = `<strong>${letters[idx]}.</strong> <span>${escapeHtml(opt)}</span>`;
        btn.addEventListener('click', () => handleQuizAnswer(idx, btn));
        optContainer.appendChild(btn);
      });
    }
  }

  function handleQuizAnswer(selectedIndex, selectedBtn) {
    const q = state.quizQuestions[state.currentQuizIndex];
    if (!q) return;

    const optButtons = document.querySelectorAll('.pulse-quiz-option');
    optButtons.forEach(btn => btn.disabled = true);

    const isCorrect = selectedIndex === q.correctIndex;
    if (isCorrect) {
      selectedBtn.classList.add('correct');
      state.quizScore++;
    } else {
      selectedBtn.classList.add('incorrect');
      if (optButtons[q.correctIndex]) {
        optButtons[q.correctIndex].classList.add('correct');
      }
    }

    const feedbackEl = document.getElementById('pulseQuizFeedback');
    if (feedbackEl) {
      feedbackEl.style.display = 'block';
      feedbackEl.innerHTML = `
        <div style="font-weight:700; color:${isCorrect ? 'var(--color-primary)' : 'var(--color-text-secondary)'}; margin-bottom:0.25rem;">
          ${isCorrect ? '✓ Correct!' : '✗ Not quite.'}
        </div>
        <div>${escapeHtml(q.explanation)} <span class="pulse-citation-tag">${escapeHtml(q.citation || 'Slide Reference')}</span></div>
        <div style="margin-top:0.65rem;">
          <button id="btnNextQuiz" class="btn btn-primary btn-sm">
            ${state.currentQuizIndex < state.quizQuestions.length - 1 ? 'Next Question →' : 'Complete Quiz'}
          </button>
        </div>
      `;
      const nextBtn = document.getElementById('btnNextQuiz');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          if (state.currentQuizIndex < state.quizQuestions.length - 1) {
            state.currentQuizIndex++;
            renderQuiz();
          } else {
            showQuizCompleted();
          }
        });
      }
    }
  }

  function showQuizCompleted() {
    const qTitle = document.getElementById('pulseQuizQuestion');
    const optContainer = document.getElementById('pulseQuizOptions');
    const feedbackEl = document.getElementById('pulseQuizFeedback');

    if (qTitle) qTitle.textContent = `🎉 Quiz Completed! Score: ${state.quizScore} / ${state.quizQuestions.length}`;
    if (optContainer) optContainer.innerHTML = '';
    if (feedbackEl) {
      feedbackEl.style.display = 'block';
      const pct = Math.round((state.quizScore / state.quizQuestions.length) * 100);
      feedbackEl.innerHTML = `
        <div style="font-size:1.1rem; font-weight:700; color:var(--color-primary); margin-bottom:0.5rem;">
          Mastery Level: ${pct}%
        </div>
        <p>Great practice session! You can retake this quiz or start a Focus Reactor session to anchor your knowledge.</p>
        <div style="display:flex; gap:0.5rem; margin-top:0.75rem;">
          <button id="btnRetakeQuiz" class="btn btn-outline btn-sm">Retake Quiz</button>
          <button id="btnQuizPomodoro" class="btn btn-primary btn-sm">Launch Focus Reactor</button>
        </div>
      `;
      document.getElementById('btnRetakeQuiz')?.addEventListener('click', () => {
        state.currentQuizIndex = 0;
        state.quizScore = 0;
        renderQuiz();
      });
      document.getElementById('btnQuizPomodoro')?.addEventListener('click', launchPomodoro);
    }
  }

  // -------------------------------------------------------------
  // FOCUS REACTOR INTEGRATION
  // -------------------------------------------------------------
  function launchPomodoro() {
    const activeDoc = usingCourseLibrary()
      ? { title: sourcesTitle([]), courseId: state.activeCourseId }
      : state.documents.find(d => d.id === state.activeDocId);
    const courseId = docCourseId(activeDoc) || (state.activeCourseId !== 'all' ? state.activeCourseId : 'c1');

    try {
      sessionStorage.setItem('focuspulse_launch_pomodoro', JSON.stringify({
        courseId,
        lectureTitle: activeDoc ? activeDoc.title : 'Pulse AI Study Material',
        timestamp: Date.now()
      }));
    } catch (e) {}

    window.location.href = `timer.html?course=${encodeURIComponent(courseId)}&ref=pulse_ai`;
  }

  // -------------------------------------------------------------
  // EVENT LISTENERS & DOM HOOKS
  // -------------------------------------------------------------
  function setupEventListeners() {
    // Mode Pills
    document.querySelectorAll('.pulse-mode-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.pulse-mode-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.mode = btn.dataset.mode;
        if (window.Utils && window.Utils.showToast) {
          Utils.showToast(`Switched to ${btn.textContent.trim()}`, 'info');
        }
      });
    });

    // New Chat Button
    document.getElementById('btnNewChat')?.addEventListener('click', createNewChat);

    // Course Filter
    document.getElementById('pulseCourseFilter')?.addEventListener('change', (e) => {
      state.activeCourseId = e.target.value;
      // Picking a course means: answer from that course's whole library
      state.sourceScope = state.activeCourseId === 'all' ? 'doc' : 'course';
      renderChatHistory();
      renderDocumentsList();
      if (state.activeCourseId !== 'all' && window.Utils && window.Utils.showToast) {
        const count = courseDocs(state.activeCourseId).length;
        Utils.showToast(count
          ? `Pulse AI will answer from all ${count} file${count === 1 ? '' : 's'} in the ${courseLabel(state.activeCourseId)} library.`
          : `The ${courseLabel(state.activeCourseId)} library is empty. Add its lectures and sheets under Lectures.`, 'info');
      }
    });

    // Left Panel Nav Tabs (Chats vs Lectures)
    document.querySelectorAll('.pulse-nav-tab').forEach(tab => {
      tab.addEventListener('click', () => showLeftPanel(tab.dataset.view));
    });

    // The badge above the chat shows what Pulse AI reads; clicking it opens that list
    const sourceBadge = document.getElementById('pulseActiveDocBadge');
    if (sourceBadge) {
      sourceBadge.setAttribute('role', 'button');
      sourceBadge.tabIndex = 0;
      sourceBadge.style.cursor = 'pointer';
      const openLibrary = () => showLeftPanel('docs');
      sourceBadge.addEventListener('click', openLibrary);
      sourceBadge.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLibrary(); } });
    }

    // Library list: pick a file, move it to another course, remove it, or open a course's library
    const docList = document.getElementById('pulseDocList');
    docList?.addEventListener('change', (e) => {
      const select = e.target.closest('[data-doc-course]');
      if (select) moveDocumentToCourse(select.dataset.docCourse, select.value);
    });
    docList?.addEventListener('click', (e) => {
      const remove = e.target.closest('.pulse-doc-delete');
      if (remove) { e.stopPropagation(); deleteDocument(remove.dataset.id); return; }
      const group = e.target.closest('[data-open-course]');
      if (group) { useCourseLibrary(group.dataset.openCourse); return; }
      if (e.target.closest('.pulse-doc-course')) return; // the course menu, not a pick
      const item = e.target.closest('.pulse-doc-item');
      if (item) selectDocument(item.dataset.docId);
    });
    document.getElementById('pulseLibraryHeader')?.addEventListener('click', (e) => {
      if (e.target.closest('[data-use-course]')) useCourseLibrary(state.activeCourseId);
    });

    // Send Button & Textarea Enter Key
    const sendBtn = document.getElementById('btnSendMessage');
    const input = document.getElementById('pulseMessageInput');

    sendBtn?.addEventListener('click', sendMessage);
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    // Auto-expand Textarea
    input?.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 140) + 'px';
    });

    // Suggestion Chips
    document.querySelectorAll('.pulse-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        if (input) {
          input.value = chip.textContent.replace(/^[⚡📋💡🎯]\s*/, '').trim();
          input.focus();
          sendMessage();
        }
      });
    });

    // + Add Lecture Buttons (Stage header, Sidebar header, Sidebar list)
    document.getElementById('btnStageAddLect')?.addEventListener('click', openAddLectureModal);
    document.getElementById('btnSidebarAddLect')?.addEventListener('click', openAddLectureModal);
    document.getElementById('btnUploadDoc')?.addEventListener('click', openAddLectureModal);

    // Add Lecture Modal Controls
    document.getElementById('btnCloseAddLectModal')?.addEventListener('click', closeAddLectureModal);
    document.getElementById('btnCancelAddLect')?.addEventListener('click', closeAddLectureModal);
    document.getElementById('btnSubmitAddLect')?.addEventListener('click', handleAddLectureSubmit);

    // Modal Tabs (Paste vs File)
    const tabPaste = document.getElementById('tabAddLectPaste');
    const tabFile = document.getElementById('tabAddLectFile');
    const panelPaste = document.getElementById('panelAddLectPaste');
    const panelFile = document.getElementById('panelAddLectFile');

    tabPaste?.addEventListener('click', () => {
      tabPaste.classList.add('active', 'btn-secondary');
      tabPaste.classList.remove('btn-ghost');
      tabFile?.classList.remove('active', 'btn-secondary');
      tabFile?.classList.add('btn-ghost');
      if (panelPaste) panelPaste.style.display = 'block';
      if (panelFile) panelFile.style.display = 'none';
    });

    tabFile?.addEventListener('click', () => {
      tabFile.classList.add('active', 'btn-secondary');
      tabFile.classList.remove('btn-ghost');
      tabPaste?.classList.remove('active', 'btn-secondary');
      tabPaste?.classList.add('btn-ghost');
      if (panelPaste) panelPaste.style.display = 'none';
      if (panelFile) panelFile.style.display = 'block';
    });

    // File Drop Zone & Input
    const dropZone = document.getElementById('pulseDropZone');
    const modalFileInput = document.getElementById('modalLectFileInput');

    dropZone?.addEventListener('click', () => modalFileInput?.click());

    // Drag and drop a file onto the box (same path as choosing it with the file picker)
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    const lectureModalOpen = () => document.getElementById('addLectureModal')?.classList.contains('active');
    ['dragenter', 'dragover'].forEach(type => dropZone?.addEventListener(type, (e) => {
      if (!hasFiles(e) || state.isUploading) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      dropZone.classList.add('is-dragover');
    }));
    dropZone?.addEventListener('dragleave', (e) => {
      if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove('is-dragover');
    });
    dropZone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('is-dragover');
      if (state.isUploading) return;
      addPendingFiles(e.dataTransfer?.files);
    });
    // A file dropped next to the box should not make the browser open it and leave the page.
    ['dragover', 'drop'].forEach(type => document.addEventListener(type, (e) => {
      if (hasFiles(e) && lectureModalOpen() && !dropZone?.contains(e.target)) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
      }
    }));
    modalFileInput?.addEventListener('change', (e) => {
      addPendingFiles(e.target.files);
      e.target.value = ''; // so choosing the same file again after removing it still works
    });
    document.getElementById('fileSelectedList')?.addEventListener('click', (e) => {
      const remove = e.target.closest('[data-remove-file]');
      if (!remove || state.isUploading) return;
      state.pendingFiles.splice(Number(remove.dataset.removeFile), 1);
      renderPendingFiles();
    });

    // Launch Reactor Button in Top Bar
    document.getElementById('btnLaunchReactor')?.addEventListener('click', launchPomodoro);

    // Right Intel Panel Tabs (Summary, Flashcards, Quiz)
    document.querySelectorAll('.pulse-intel-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.pulse-intel-tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        const sumView = document.getElementById('pulseSummaryView');
        const fcView = document.getElementById('pulseFlashcardsView');
        const qzView = document.getElementById('pulseQuizView');

        if (sumView) sumView.style.display = tab === 'summary' ? 'flex' : 'none';
        if (fcView) fcView.style.display = tab === 'flashcards' ? 'flex' : 'none';
        if (qzView) qzView.style.display = tab === 'quiz' ? 'flex' : 'none';
      });
    });

    // Summary Sub-mode buttons
    document.querySelectorAll('.pulse-btn-summary-mode').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.pulse-btn-summary-mode').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderSummary(btn.dataset.type);
      });
    });

    // Flashcard Controls
    document.getElementById('pulseFlipCard')?.addEventListener('click', toggleFlipCard);
    document.getElementById('btnNextCard')?.addEventListener('click', nextFlashcard);
    document.getElementById('btnPrevCard')?.addEventListener('click', prevFlashcard);
    document.getElementById('btnMarkMastered')?.addEventListener('click', toggleMastered);
    document.getElementById('btnGenerateFlashcards')?.addEventListener('click', () => generateStudyTool('flashcards'));
    document.getElementById('btnGenerateQuiz')?.addEventListener('click', () => generateStudyTool('quiz'));

    // Toggle Intel Panel (Mobile/Tablet)
    document.getElementById('btnToggleIntel')?.addEventListener('click', () => {
      const panel = document.getElementById('pulseIntelPanel');
      if (panel) panel.classList.toggle('open');
    });
  }

  // -------------------------------------------------------------
  // UTILITY HELPERS
  // -------------------------------------------------------------
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatMarkdown(text) {
    if (!text) return '';

    // Code blocks are set aside first so nothing inside them is formatted.
    const codeBlocks = [];
    const source = escapeHtml(String(text)).replace(/\r\n?/g, '\n')
      .replace(/```[^\n`]*\n?([\s\S]*?)(?:```|$)/g, (match, code) => {
        codeBlocks.push(`<pre><code>${code.replace(/\n$/, '')}</code></pre>`);
        return `\n\u0000${codeBlocks.length - 1}\u0000\n`;
      });

    const blocks = [];
    let paragraph = [];
    let list = null; // { type: 'ul' | 'ol', items: [] }
    const flushParagraph = () => {
      if (paragraph.length) blocks.push(`<p>${paragraph.join('<br>')}</p>`);
      paragraph = [];
    };
    const flushList = () => {
      if (list) blocks.push(`<${list.type}>${list.items.map(item => `<li>${item}</li>`).join('')}</${list.type}>`);
      list = null;
    };

    source.split('\n').forEach(rawLine => {
      const line = rawLine.trimEnd();
      const code = line.match(/^\u0000(\d+)\u0000$/);
      const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/);
      const bullet = line.match(/^\s*[-*+•]\s+(.*)$/);
      const numbered = line.match(/^\s*(\d{1,3})[.)]\s+(.*)$/);

      if (!line.trim()) { flushParagraph(); flushList(); return; }
      if (code) { flushParagraph(); flushList(); blocks.push(codeBlocks[Number(code[1])]); return; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushParagraph(); flushList(); blocks.push('<hr>'); return; }
      if (heading) {
        flushParagraph(); flushList();
        const small = heading[1].length >= 3;
        blocks.push(small
          ? `<h4 style="margin:0.75rem 0 0.35rem; color:var(--color-primary); font-size:1rem;">${formatInline(heading[2])}</h4>`
          : `<h3 style="margin:0.85rem 0 0.4rem; color:var(--color-primary); font-size:1.1rem;">${formatInline(heading[2])}</h3>`);
        return;
      }
      if (bullet || numbered) {
        const type = bullet ? 'ul' : 'ol';
        flushParagraph();
        if (list && list.type !== type) flushList();
        if (!list) list = { type, items: [] };
        list.items.push(formatInline(bullet ? bullet[1] : numbered[2]));
        return;
      }
      if (list && /^\s{2,}\S/.test(rawLine)) {
        // An indented line continues the previous list item
        list.items[list.items.length - 1] += `<br>${formatInline(line.trim())}`;
        return;
      }
      flushList();
      paragraph.push(formatInline(line.trim()));
    });
    flushParagraph();
    flushList();
    return blocks.join('');
  }

  // Bold, italic, inline code and slide citations inside one line (text is already HTML-escaped).
  function formatInline(line) {
    const codeSpans = [];
    let out = line.replace(/`([^`]+)`/g, (match, code) => {
      codeSpans.push(`<code>${code}</code>`);
      return `\u0001${codeSpans.length - 1}\u0001`;
    });

    // **bold** / __bold__, then *italic*. A star only opens/closes italics when it hugs a word,
    // so "2 * 3" or a lone "*" stays as it is instead of swallowing the rest of the answer.
    out = out.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<strong><em>$1</em></strong>');
    out = out.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>');
    out = out.replace(/(^|[^*\w])\*(?=[^\s*])([^*]*?[^\s*])\*(?![*\w])/g, '$1<em>$2</em>');
    // Leftover stars next to formatting (the AI sometimes closes "**" with "*") are noise.
    out = out.replace(/\*+(?=<\/?(?:strong|em)>)|(?<=<\/?(?:strong|em)>)\*+/g, '');

    // Citations: [Slide 4], [Slides 21, 32], [Slide 5, 28], [Slides 3-5], [Slide 2 and Slide 7], [Sec 2.1]
    // and, from a course library, [Week 3 Networks, Slide 4] (file title first).
    // (the text is HTML-escaped here, so "&" arrives as "&amp;")
    const KIND = '(Slides?|Sec(?:tion)?s?)';
    const REFS = '(\\d[\\d.]*(?:\\s*(?:[,–—-]|&amp;|\\band\\b)\\s*(?:(?:Slides?|Sec(?:tion)?s?)\\s*)?\\d[\\d.]*)*)';
    const tags = (match, kind, refs, source = '') => {
      const label = /^sec/i.test(kind) ? 'Sec' : 'Slide';
      const parts = refs.split(/\s*(?:,|&amp;|\band\b)\s*/i)
        .map(part => part.replace(/^(?:Slides?|Sec(?:tion)?s?)\s*/i, '').trim())
        .filter(part => /^\d+(?:\.\d+)*(?:\s*[–—-]\s*\d+(?:\.\d+)*)?$/.test(part));
      if (!parts.length) return match;
      const name = source.trim();
      const shortName = name.length > 28 ? `${name.slice(0, 26).trim()}…` : name;
      return parts.map(part => {
        const ref = `${label} ${part.replace(/\s*[–—-]\s*/, '–')}`;
        return name
          ? `<span class="pulse-citation-tag" title="${name.replace(/"/g, '&quot;')}, ${ref}">${shortName} · ${ref}</span>`
          : `<span class="pulse-citation-tag">${ref}</span>`;
      }).join(' ');
    };
    out = out.replace(new RegExp(`\\[([^\\[\\]]{1,100}?)\\s*[,:|–—]\\s*${KIND}\\s+${REFS}\\s*\\]`, 'gi'),
      (match, source, kind, refs) => (/^\s*(?:Slides?|Sec(?:tion)?s?)\b/i.test(source) ? match : tags(match, kind, refs, source)));
    out = out.replace(new RegExp(`\\[\\s*${KIND}\\s+${REFS}\\s*\\]`, 'gi'), (match, kind, refs) => tags(match, kind, refs));

    return out.replace(/\u0001(\d+)\u0001/g, (match, index) => codeSpans[Number(index)]);
  }

  // Auto-boot on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.FocusPulseAI = {
    init,
    sendMessage,
    createNewChat,
    openAddLectureModal,
    renderSummary,
    launchPomodoro
  };

})();
