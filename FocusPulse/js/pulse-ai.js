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
    if (courseParam) {
      state.activeCourseId = courseParam;
      const select = document.getElementById('pulseCourseFilter');
      if (select) select.value = courseParam;
    }

    renderDocumentsList();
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
    const selects = [document.getElementById('pulseCourseFilter'), document.getElementById('lectPasteCourse')];
    selects.forEach(select => {
      if (!select) return;
      const isFilter = select.id === 'pulseCourseFilter';
      select.innerHTML = isFilter ? '<option value="all">All Courses</option>' : '';
      if (window.Courses && typeof window.Courses.getAll === 'function') {
        const courses = window.Courses.getAll(false);
        courses.forEach(c => {
          const opt = document.createElement('option');
          opt.value = c.id;
          opt.textContent = `${c.icon || '📚'} ${c.code || c.name}`;
          select.appendChild(opt);
        });
      }
    });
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

    // Retrieve active document
    const activeDoc = state.documents.find(d => d.id === state.activeDocId);
    const docContext = activeDoc ? activeDoc.text : '';

    let accumulatedText = '';
    try {
      // 1. Try real SSE streaming via the backend server
      accumulatedText = await callStreamingGemini(text, state.mode, docContext, (delta) => {
        accumulatedText += delta;
        contentEl.innerHTML = formatMarkdown(accumulatedText);
        const wrap = document.getElementById('pulseMessagesWrap');
        if (wrap) wrap.scrollTop = wrap.scrollHeight;
      }, activeDoc?.serverDocumentId || activeDoc?.id);
    } catch (apiError) {
      // 2. Seamless client-side academic simulation engine (runs 100% offline or on Live Server)
      accumulatedText = '';
      accumulatedText = await simulateAcademicStream(text, state.mode, activeDoc, (delta) => {
        accumulatedText += delta;
        contentEl.innerHTML = formatMarkdown(accumulatedText);
        const wrap = document.getElementById('pulseMessagesWrap');
        if (wrap) wrap.scrollTop = wrap.scrollHeight;
      });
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
  async function callStreamingGemini(userPrompt, mode, docContext, onChunk, documentId) {
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: userPrompt, mode, documentId, stream: true })
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      throw new Error(problem.error || `Pulse AI request failed (${response.status}).`);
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
        if (part.error) throw new Error(part.error);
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
  function renderDocumentsList() {
    const list = document.getElementById('pulseDocList');
    if (!list) return;

    list.innerHTML = '';
    state.documents.forEach(doc => {
      const item = document.createElement('div');
      item.className = `pulse-doc-item ${doc.id === state.activeDocId ? 'active' : ''}`;
      item.innerHTML = `
        <div class="pulse-doc-icon">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
        </div>
        <div class="pulse-doc-meta" style="flex:1; overflow:hidden;">
          <div class="pulse-doc-name" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(doc.title)}</div>
          <div class="pulse-doc-sub">${escapeHtml(doc.slideCount || 6)} slides • ${escapeHtml(doc.fileName)}</div>
        </div>
        <button class="pulse-doc-delete" title="Remove lecture" data-id="${escapeHtml(doc.id)}" style="background:none; border:none; color:var(--text-muted); cursor:pointer; padding:4px 6px; border-radius:4px;">✕</button>
      `;
      item.addEventListener('click', (e) => {
        if (e.target.closest('.pulse-doc-delete')) return;
        state.activeDocId = doc.id;
        saveDocuments();
        renderDocumentsList();
        updateActiveDocDisplay();
        renderSummary('quick');
      });

      const delBtn = item.querySelector('.pulse-doc-delete');
      delBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteDocument(doc.id);
      });

      list.appendChild(item);
    });

    updateActiveDocDisplay();
  }

  async function deleteDocument(docId) {
    if (!await Utils.confirmDialog('Remove this lecture from your library?', { title: 'Remove lecture', confirmLabel: 'Remove' })) return;
    state.documents = state.documents.filter(d => d.id !== docId);
    if (state.activeDocId === docId) {
      state.activeDocId = state.documents[0]?.id || null;
    }
    saveDocuments();
    renderDocumentsList();
    updateActiveDocDisplay();
    if (window.Utils && window.Utils.showToast) {
      Utils.showToast('Lecture removed.', 'info');
    }
  }

  function updateActiveDocDisplay() {
    const activeDoc = state.documents.find(d => d.id === state.activeDocId);
    const badge = document.getElementById('pulseActiveDocBadge');
    if (!badge) return;

    if (activeDoc) {
      badge.classList.add('has-doc');
      badge.innerHTML = `
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
        <span>${escapeHtml(activeDoc.title.length > 25 ? activeDoc.title.substring(0, 25) + '...' : activeDoc.title)}</span>
      `;
    } else {
      badge.classList.remove('has-doc');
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
    Utils.openModal('addLectureModal');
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

    if (activeTab === 'paste') {
      const titleInput = document.getElementById('lectPasteTitle');
      const contentInput = document.getElementById('lectPasteContent');
      const courseSelect = document.getElementById('lectPasteCourse');
      const slidesInput = document.getElementById('lectPasteSlides');

      const title = titleInput?.value.trim();
      const content = contentInput?.value.trim();
      const courseId = courseSelect?.value || 'c1';
      const slideCount = parseInt(slidesInput?.value, 10) || 8;

      if (!title) {
        if (window.Utils) Utils.showToast('Please enter a lecture title.', 'warning');
        titleInput?.focus();
        return;
      }
      if (!content) {
        if (window.Utils) Utils.showToast('Please paste or write lecture notes content.', 'warning');
        contentInput?.focus();
        return;
      }

      const doc = {
        id: 'doc_' + Date.now(),
        title,
        courseId,
        fileName: title + '.txt',
        slideCount,
        text: content,
        userId: getCurrentUserId(),
        createdAt: new Date().toISOString()
      };

      state.documents.unshift(doc);
      state.activeDocId = doc.id;
      saveDocuments();
      renderDocumentsList();
      updateActiveDocDisplay();

      // Automatically switch to Lecture Mode so answers ground in this lecture
      const lecturePill = document.querySelector('.pulse-mode-pill[data-mode="lecture"]');
      if (lecturePill) lecturePill.click();

      closeAddLectureModal();
      if (titleInput) titleInput.value = '';
      if (contentInput) contentInput.value = '';

      if (window.Utils && window.Utils.showToast) {
        Utils.showToast(`Lecture "${doc.title}" added & attached to AI!`, 'success');
      }
    } else {
      // File upload panel
      const fileInput = document.getElementById('modalLectFileInput');
      const file = fileInput?.files?.[0];
      if (!file) {
        if (window.Utils) Utils.showToast('Please choose a lecture file first.', 'warning');
        return;
      }
      await handleFileUpload(file);
      closeAddLectureModal();
    }
  }

  async function handleFileUpload(file) {
    if (!file) return;

    try {
      // Try server upload first
      const form = new FormData();
      form.append('file', file);
      form.append('courseId', state.activeCourseId !== 'all' ? state.activeCourseId : 'general');

      let doc;
      try {
        const response = await fetch('/api/ai/upload', { method: 'POST', body: form });
        if (response.ok) {
          const result = await response.json();
          doc = { ...result.document, id: result.document.id, serverDocumentId: result.document.id, userId: getCurrentUserId() };
        }
      } catch (err) {
        // Server offline
      }

      // If server didn't handle, read client-side
      if (!doc) {
        const text = await readFileAsText(file);
        doc = {
          id: 'doc_' + Date.now(),
          title: file.name.replace(/\.[^/.]+$/, ''),
          courseId: state.activeCourseId !== 'all' ? state.activeCourseId : 'c1',
          fileName: file.name,
          slideCount: Math.max(1, Math.round(text.length / 400)),
          text,
          userId: getCurrentUserId(),
          createdAt: new Date().toISOString()
        };
      }

      state.documents.unshift(doc);
      state.activeDocId = doc.id;
      saveDocuments();
      renderDocumentsList();
      updateActiveDocDisplay();

      // Switch to lecture mode
      const lecturePill = document.querySelector('.pulse-mode-pill[data-mode="lecture"]');
      if (lecturePill) lecturePill.click();

      if (window.Utils && window.Utils.showToast) {
        Utils.showToast(`Added "${file.name}" to lecture library!`, 'success');
      }
    } catch (error) {
      if (window.Utils && window.Utils.showToast) {
        Utils.showToast(error.message || 'Could not parse document file.', 'error');
      }
    }
  }

  // -------------------------------------------------------------
  // STUDY SUMMARIES GENERATOR
  // -------------------------------------------------------------
  function renderSummary(type = 'quick') {
    const display = document.getElementById('pulseSummaryDisplay');
    if (!display) return;
    const activeDoc = state.documents.find(d => d.id === state.activeDocId);
    if (!activeDoc) {
      display.textContent = 'Add a readable lecture note to create study materials grounded in your course content.';
      return;
    }

    display.innerHTML = '<div style="color:var(--text-muted); font-size:0.85rem;">Generating summary notes from this lecture…</div>';

    fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'summary', summaryType: type, documentId: activeDoc.serverDocumentId || activeDoc.id })
    })
      .then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
        return result;
      })
      .then(result => {
        display.innerHTML = formatMarkdown(result.content || 'No summary available.');
      })
      .catch(() => {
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
        display.innerHTML = formatMarkdown(summaryContent);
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
    const activeDoc = state.documents.find(doc => doc.id === state.activeDocId);
    const status = document.getElementById(type === 'quiz' ? 'pulseQuizQuestion' : 'pulseCardFrontText');
    if (!activeDoc) {
      if (status) status.textContent = 'Add and select a readable lecture first.';
      return;
    }
    if (status) status.textContent = 'Creating study material…';

    try {
      const response = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, documentId: activeDoc.serverDocumentId || activeDoc.id })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Server generate failed');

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
      // Local fallback flashcards/quiz generation from activeDoc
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
    const activeDoc = state.documents.find(d => d.id === state.activeDocId);
    const courseId = activeDoc?.courseId || (state.activeCourseId !== 'all' ? state.activeCourseId : 'c1');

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
      renderChatHistory();
    });

    // Left Panel Nav Tabs (Chats vs Documents)
    document.querySelectorAll('.pulse-nav-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.pulse-nav-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const view = tab.dataset.view;
        const chatSec = document.getElementById('pulseChatHistorySection');
        const docSec = document.getElementById('pulseDocSection');
        if (view === 'chats') {
          if (chatSec) chatSec.style.display = 'block';
          if (docSec) docSec.style.display = 'none';
        } else {
          if (chatSec) chatSec.style.display = 'none';
          if (docSec) docSec.style.display = 'block';
        }
      });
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
    modalFileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        const info = document.getElementById('fileSelectedInfo');
        const nameEl = document.getElementById('fileSelectedName');
        const sizeEl = document.getElementById('fileSelectedSize');
        if (info) info.style.display = 'block';
        if (nameEl) nameEl.textContent = file.name;
        if (sizeEl) sizeEl.textContent = `(${Math.round(file.size / 1024)} KB)`;
      }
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

    let out = escapeHtml(text);

    // Code blocks ```code```
    out = out.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');

    // Inline code `code`
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Bold **bold**
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // Italic *italic*
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');

    // Headers ### Header
    out = out.replace(/^### (.*$)/gim, '<h4 style="margin:0.75rem 0 0.35rem; color:var(--color-primary); font-size:1rem;">$1</h4>');
    out = out.replace(/^## (.*$)/gim, '<h3 style="margin:0.85rem 0 0.4rem; color:var(--color-primary); font-size:1.1rem;">$1</h3>');

    // Citations [Slide X] or [Sec Y]
    out = out.replace(/\[(Slide \d+|Sec(?:tion)? [\d.]+)\]/gi, '<span class="pulse-citation-tag">$1</span>');

    // Unordered lists - item
    out = out.replace(/^\s*-\s+(.*$)/gim, '<li>$1</li>');
    out = out.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');

    // Line breaks to paragraphs
    out = out.split('\n\n').map(p => {
      if (p.startsWith('<pre') || p.startsWith('<h') || p.startsWith('<ul')) return p;
      return `<p>${p.replace(/\n/g, '<br>')}</p>`;
    }).join('');

    return out;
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
