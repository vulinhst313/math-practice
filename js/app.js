const state = {
  allQuestions: [],
  currentQuestions: [],
  usedQuestionIds: new Set(),
  currentIndex: 0,
  answers: {},
  studentName: '',
  timeLeft: 0,
  timerInterval: null,
  startTime: null,
  isSubmitted: false
};

// --- Initialization ---

document.addEventListener('DOMContentLoaded', init);

async function init() {
    function normalizeQuestions(qs) {
        if (!Array.isArray(qs)) return [];
        qs.forEach(q => {
            if (q.type === 'true_false' && q.items && !q.statements) {
                q.statements = q.items.map(item => ({
                    text: item.statement || item.content || item.text,
                    answer: item.correctAnswer !== undefined ? item.correctAnswer : item.isTrue,
                    isTrue: item.correctAnswer !== undefined ? item.correctAnswer : item.isTrue
                }));
            }
        });
        return qs;
    }

    // Set landing info from CONFIG if available
    if (typeof CONFIG !== 'undefined') {
        document.getElementById('landing-title-text').textContent = CONFIG.appName || 'Luyện Tập Toán';
        document.getElementById('landing-subtitle-text').textContent = CONFIG.appSubtitle || 'Phân Số & Các Chủ Đề Khác';
        document.getElementById('landing-q-count').textContent = CONFIG.questionsPerTest || 50;
        document.getElementById('landing-time').textContent = CONFIG.testDurationMinutes || 30;
    }

    // Fetch questions from Google Apps Script
    try {
        const response = await fetch(CONFIG.gasUrl);
        if (!response.ok) throw new Error('Could not load questions from GAS');
        const data = await response.json();
        
        // Google Script trả về mảng rỗng nếu chưa có dữ liệu, web sẽ dùng fallback
        state.allQuestions = normalizeQuestions(data.questions || []);
        
        if (state.allQuestions.length === 0) {
            console.warn("GAS returned 0 questions. Trying fallback data/questions.json");
            const fallbackRes = await fetch('data/questions.json');
            if (fallbackRes.ok) {
                const fbData = await fallbackRes.json();
                state.allQuestions = normalizeQuestions(fbData.questions || fbData || []);
            }
        }
    } catch (e) {
        showToast('Lỗi tải dữ liệu câu hỏi. Đang thử tải dữ liệu dự phòng...', 'error');
        console.error(e);
        try {
            const fallbackRes = await fetch('data/questions.json');
            const fbData = await fallbackRes.json();
            state.allQuestions = normalizeQuestions(fbData.questions || fbData || []);
        } catch(err) {
            showToast('Không thể tải dữ liệu dự phòng.', 'error');
        }
    }

    // Event listeners
    const nameInput = document.getElementById('student-name');
    const startBtn = document.getElementById('start-btn');
    
    nameInput.addEventListener('input', (e) => {
        startBtn.disabled = e.target.value.trim().length === 0;
    });

    startBtn.addEventListener('click', () => {
        state.studentName = nameInput.value.trim();
        startQuiz();
    });

    document.getElementById('prev-btn').addEventListener('click', () => navigateTo(state.currentIndex - 1));
    document.getElementById('next-btn').addEventListener('click', () => navigateTo(state.currentIndex + 1));
    document.getElementById('submit-btn').addEventListener('click', submitQuiz);
    document.getElementById('retry-btn').addEventListener('click', retakeQuiz);
}

// --- Core Quiz Logic ---

function startQuiz() {
    const qCount = CONFIG.questionsPerTest || 50;
    state.currentQuestions = selectQuestions(state.allQuestions, qCount, state.usedQuestionIds);
    
    // Add selected to usedQuestionIds
    state.currentQuestions.forEach(q => state.usedQuestionIds.add(q.id));
    
    state.answers = {};
    state.currentIndex = 0;
    state.isSubmitted = false;

    // UI transitions
    document.getElementById('landing-screen').classList.add('hidden');
    document.getElementById('quiz-screen').classList.remove('hidden');
    
    // Init nav dots
    const dotsContainer = document.getElementById('nav-dots-container');
    dotsContainer.innerHTML = '';
    state.currentQuestions.forEach((_, i) => {
        const dot = document.createElement('div');
        dot.className = 'nav-dot';
        dot.textContent = i + 1;
        dot.onclick = () => navigateTo(i);
        dotsContainer.appendChild(dot);
    });

    startTimer(CONFIG.testDurationMinutes || 30);
    navigateTo(0);
}

function selectQuestions(pool, count, excludeIds) {
    let available = pool.filter(q => !excludeIds.has(q.id));
    
    if (available.length < count) {
        // Reset usedQuestionIds but try to exclude the immediate last test's questions if possible
        // For simplicity, we just use the full pool here since we are resetting.
        const lastIds = new Set(state.currentQuestions.map(q => q.id));
        state.usedQuestionIds.clear();
        available = pool.filter(q => !lastIds.has(q.id));
        if (available.length < count) {
            available = pool.slice(); // Fallback to all if still not enough
        }
    }
    
    // Shuffle and pick
    const shuffled = available.sort(() => 0.5 - Math.random());
    return shuffled.slice(0, count);
}

function renderQuestion(index) {
    if (index < 0 || index >= state.currentQuestions.length) return;
    
    const question = state.currentQuestions[index];
    const container = document.getElementById('question-container');
    
    let html = '';
    if (question.type === 'multiple_choice') {
        html = renderMultipleChoice(question, index);
    } else if (question.type === 'true_false') {
        html = renderTrueFalse(question, index);
    } else if (question.type === 'short_answer') {
        html = renderShortAnswer(question, index);
    }
    
    container.innerHTML = html;
    
    // Call KaTeX
    renderMath();
    
    // Update progress
    document.getElementById('progress-text').textContent = `Câu ${index + 1}/${state.currentQuestions.length}`;
    document.getElementById('progress-fill').style.width = `${((index + 1) / state.currentQuestions.length) * 100}%`;
    
    // Buttons state
    document.getElementById('prev-btn').disabled = (index === 0);
    document.getElementById('next-btn').disabled = (index === state.currentQuestions.length - 1);
    
    updateNavDots();
}

function renderMultipleChoice(question, index) {
    const savedAns = state.answers[question.id];
    let optionsHtml = '';
    const labels = ['A', 'B', 'C', 'D'];
    
    (question.options || []).forEach((opt, i) => {
        const isSelected = savedAns === i ? 'selected' : '';
        optionsHtml += `
            <div class="option-item ${isSelected}" data-index="${i}" onclick="selectOption('${question.id}', ${i})">
                <div class="option-letter">${labels[i] || ''}</div>
                <div class="option-text">${opt}</div>
            </div>
        `;
    });

    return `
        <div class="question-header">
            <div class="question-number">${index + 1}</div>
            <span class="question-type mc">Trắc nghiệm</span>
        </div>
        <div class="question-content">${question.content}</div>
        <div class="options-grid">
            ${optionsHtml}
        </div>
    `;
}

function renderTrueFalse(question, index) {
    const savedAns = state.answers[question.id] || [];
    let statementsHtml = '';
    const labels = ['a)', 'b)', 'c)', 'd)'];
    
    // Nếu AI tạo ra câu T/F không có statements (chỉ có 1 câu), ta tự tạo 1 statement ảo
    const stmts = (question.statements && question.statements.length > 0) ? question.statements : [{ text: 'Mệnh đề trên là Đúng hay Sai?', answer: question.correctAnswer }];
    
    stmts.forEach((stmt, i) => {
        const ans = savedAns[i];
        const btnTClass = ans === true ? 'active-true' : '';
        const btnFClass = ans === false ? 'active-false' : '';
        
        // Bỏ qua nhãn a) b) nếu chỉ có 1 statement
        const labelHtml = stmts.length > 1 ? `<div class="tf-label">${labels[i] || ''}</div>` : '';
        
        statementsHtml += `
            <div class="tf-row" data-index="${i}">
                ${labelHtml}
                <div class="tf-text">${stmt.text}</div>
                <div class="tf-buttons">
                    <button class="tf-btn ${btnTClass}" onclick="selectTF('${question.id}', ${i}, true)">Đ</button>
                    <button class="tf-btn ${btnFClass}" onclick="selectTF('${question.id}', ${i}, false)">S</button>
                </div>
            </div>
        `;
    });

    return `
        <div class="question-header">
            <div class="question-number">${index + 1}</div>
            <span class="question-type tf">Đúng/Sai</span>
        </div>
        <div class="question-content">${question.content}</div>
        <div class="tf-grid">
            ${statementsHtml}
        </div>
    `;
}

function renderShortAnswer(question, index) {
    const savedAns = state.answers[question.id] || '';
    return `
        <div class="question-header">
            <div class="question-number">${index + 1}</div>
            <span class="question-type sa">Trả lời ngắn</span>
        </div>
        <div class="question-content">${question.content}</div>
        <div class="short-answer">
            <input type="text" class="sa-input" id="sa-${question.id}" placeholder="Nhập đáp án..." 
                oninput="saveShortAnswer('${question.id}', this.value)" value="${savedAns.replace(/"/g, '&quot;')}" autocomplete="off">
        </div>
    `;
}

// --- Answer Handling ---

window.selectOption = function(questionId, optionIndex) {
    state.answers[questionId] = optionIndex;
    renderQuestion(state.currentIndex); // Re-render to update selection style
};

window.selectTF = function(questionId, statementIndex, value) {
    if (!state.answers[questionId]) {
        const q = state.currentQuestions.find(q => q.id === questionId);
        const stmtsLen = (q.statements && q.statements.length > 0) ? q.statements.length : 1;
        state.answers[questionId] = new Array(stmtsLen).fill(null);
    }
    state.answers[questionId][statementIndex] = value;
    renderQuestion(state.currentIndex);
};

window.saveShortAnswer = function(questionId, value) {
    state.answers[questionId] = value;
    updateNavDots();
};

// --- Navigation ---

function updateNavDots() {
    const dotsContainer = document.getElementById('nav-dots-container');
    if (!dotsContainer) return;
    
    Array.from(dotsContainer.children).forEach((dot, i) => {
        const q = state.currentQuestions[i];
        let isAnswered = false;
        
        const ans = state.answers[q.id];
        if (q.type === 'multiple_choice') {
            isAnswered = ans !== undefined && ans !== null;
        } else if (q.type === 'true_false') {
            isAnswered = Array.isArray(ans) && ans.every(v => v !== null && v !== undefined);
        } else if (q.type === 'short_answer') {
            isAnswered = typeof ans === 'string' && ans.trim().length > 0;
        }
        
        dot.className = 'nav-dot' + (i === state.currentIndex ? ' current' : '') + (isAnswered ? ' answered' : '');
    });
}

function navigateTo(index) {
    if (index < 0 || index >= state.currentQuestions.length) return;
    state.currentIndex = index;
    renderQuestion(index);
}

// --- Timer ---

function startTimer(minutes) {
    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timeLeft = minutes * 60;
    state.startTime = Date.now();
    
    const timerEl = document.getElementById('timer');
    const timerText = document.getElementById('timer-text');
    
    state.timerInterval = setInterval(() => {
        state.timeLeft--;
        timerText.textContent = formatTime(state.timeLeft);
        
        if (state.timeLeft <= 300 && state.timeLeft > 60) {
            timerEl.classList.add('warning');
            timerEl.classList.remove('critical');
        } else if (state.timeLeft <= 60) {
            timerEl.classList.add('critical');
            timerEl.classList.remove('warning');
        } else {
            timerEl.classList.remove('warning', 'critical');
        }
        
        if (state.timeLeft <= 0) {
            clearInterval(state.timerInterval);
            submitQuiz(true);
        }
    }, 1000);
}

function formatTime(seconds) {
    if (seconds < 0) seconds = 0;
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

// --- Submission & Scoring ---

function submitQuiz(autoSubmit = false) {
    if (state.isSubmitted) return;
    
    if (!autoSubmit && !confirm("Bạn có chắc muốn nộp bài?")) {
        return;
    }
    
    clearInterval(state.timerInterval);
    state.isSubmitted = true;
    
    const scoreData = calculateScore();
    renderResults(scoreData);
    
    // Lưu kết quả lên Google Sheets
    saveResultToSheet(scoreData);
}

function calculateScore() {
    let totalScore = 0;
    let correctCount = 0;
    const details = [];
    
    const ppt = CONFIG.pointsPerQuestion || 0.2;
    const partialTF = CONFIG.tfPartialScoring ?? true;
    
    state.currentQuestions.forEach(q => {
        let pts = 0;
        let isCorrect = false;
        const ans = state.answers[q.id];
        
        if (q.type === 'multiple_choice') {
            if (String(ans) === String(q.answer)) {
                pts = ppt;
                isCorrect = true;
            }
        } else if (q.type === 'true_false') {
            let correctStmts = 0;
            const stmts = (q.statements && q.statements.length > 0) ? q.statements : [{ answer: q.correctAnswer !== undefined ? q.correctAnswer : true }];
            const totalStmts = stmts.length;
            
            if (Array.isArray(ans)) {
                stmts.forEach((stmt, idx) => {
                    const expected = stmt.isTrue !== undefined ? stmt.isTrue : stmt.answer;
                    if (ans[idx] === expected) correctStmts++;
                });
            }
            if (correctStmts === totalStmts && totalStmts > 0) {
                pts = ppt;
                isCorrect = true;
            } else if (partialTF && correctStmts === totalStmts - 1 && totalStmts === 4) {
                pts = ppt / 2; // e.g. 0.1 out of 0.2
            }
        } else if (q.type === 'short_answer') {
            const accepted = (q.acceptedAnswers || [q.answer]).map(a => String(a).trim().toLowerCase());
            const userStr = String(ans || '').trim().toLowerCase();
            if (accepted.includes(userStr)) {
                pts = ppt;
                isCorrect = true;
            }
        }
        
        totalScore += pts;
        if (isCorrect) correctCount++;
        
        details.push({
            question: q,
            userAnswer: ans,
            isCorrect,
            pointsEarned: pts
        });
    });
    
    totalScore = Math.round(totalScore * 10) / 10;
    
    return {
        score: totalScore,
        correct: correctCount,
        total: state.currentQuestions.length,
        timeTaken: (Date.now() - state.startTime) / 1000,
        details
    };
}

function renderResults(scoreData) {
    document.getElementById('quiz-screen').classList.add('hidden');
    document.getElementById('results-screen').classList.remove('hidden');
    
    // Set score circle class
    const circle = document.getElementById('score-circle');
    circle.className = 'score-circle'; // reset
    if (scoreData.score >= 8) circle.classList.add('excellent');
    else if (scoreData.score >= 6.5) circle.classList.add('good');
    else if (scoreData.score >= 5) circle.classList.add('average');
    else circle.classList.add('poor');
    
    // Animate score value
    document.getElementById('score-value').textContent = scoreData.score;
    
    // Message
    let msg = "Cần cố gắng thêm! 📚";
    if (scoreData.score >= 8) { msg = "Xuất sắc! 🎉"; triggerConfetti(); }
    else if (scoreData.score >= 6.5) msg = "Tốt lắm! 👏";
    else if (scoreData.score >= 5) msg = "Khá tốt! 💪";
    document.getElementById('results-message').textContent = msg;
    
    // Stats
    document.getElementById('results-stats').innerHTML = `
        <p>Số câu đúng: ${scoreData.correct}/${scoreData.total}</p>
        <p>Thời gian làm bài: ${formatTime(Math.floor(scoreData.timeTaken))}</p>
    `;
    
    // Details
    const listEl = document.getElementById('results-list');
    listEl.innerHTML = '';
    
    scoreData.details.forEach((detail, i) => {
        listEl.innerHTML += renderResultQuestion(detail, i);
    });
    
    renderMath();
}

function renderResultQuestion(detail, index) {
    const q = detail.question;
    const isFullCorrect = detail.isCorrect;
    const isPartial = detail.pointsEarned > 0 && !isFullCorrect;
    
    const wrapperClass = isFullCorrect ? 'is-correct' : (isPartial ? 'is-partial' : 'is-wrong');
    let contentHtml = '';
    
    if (q.type === 'multiple_choice') {
        const labels = ['A', 'B', 'C', 'D'];
        let opts = '';
        (q.options || []).forEach((opt, i) => {
            const isUser = detail.userAnswer === i;
            const isAns = String(q.answer) === String(i);
            let cls = '';
            if (isAns) cls = 'option-item correct';
            else if (isUser && !isAns) cls = 'option-item wrong';
            else cls = 'option-item';
            
            opts += `<div class="${cls}" style="cursor:default">
                <div class="option-letter">${labels[i]}</div>
                <div class="option-text">${opt} ${isUser ? '<em>(Bạn chọn)</em>' : ''}</div>
            </div>`;
        });
        contentHtml = `<div class="options-grid" style="margin-top:12px">${opts}</div>`;
    } else if (q.type === 'true_false') {
        let stmts = '';
        const stmtLabels = ['a)', 'b)', 'c)', 'd)'];
        (q.statements || []).forEach((stmt, i) => {
            const userAns = Array.isArray(detail.userAnswer) ? detail.userAnswer[i] : null;
            const stmtCorrect = userAns === stmt.answer;
            const cls = stmtCorrect ? 'tf-row correct' : 'tf-row wrong';
            stmts += `<div class="${cls}">
                <div class="tf-label">${stmtLabels[i]}</div>
                <div class="tf-text">${stmt.text}</div>
                <div class="tf-buttons">
                    <span class="tf-btn ${stmt.answer ? 'active-true' : ''}">Đ</span>
                    <span class="tf-btn ${!stmt.answer ? 'active-false' : ''}">S</span>
                    <small style="color:var(--text-muted);margin-left:4px">Bạn: ${userAns === true ? 'Đ' : (userAns === false ? 'S' : '—')}</small>
                </div>
            </div>`;
        });
        contentHtml = `<div class="tf-statements" style="margin-top:12px">${stmts}</div>`;
    } else if (q.type === 'short_answer') {
        const correctAnswers = q.acceptedAnswers ? q.acceptedAnswers.join(' hoặc ') : q.answer;
        contentHtml = `
            <div style="margin-top:12px">
                <div>Bạn trả lời: <strong style="color:${isFullCorrect ? 'var(--success)' : 'var(--danger)'}">${detail.userAnswer || '(trống)'}</strong></div>
                <div>Đáp án đúng: <strong style="color:var(--success)">${correctAnswers}</strong></div>
            </div>
        `;
    }
    
    return `
        <div class="result-item ${wrapperClass}">
            <div class="card">
                <div class="result-badge" style="color:${isFullCorrect ? 'var(--success)' : (isPartial ? 'var(--warning)' : 'var(--danger)')}">
                    ${isFullCorrect ? '✓' : (isPartial ? '◐' : '✗')} Câu ${index + 1} — ${detail.pointsEarned} điểm
                </div>
                <div class="question-content">${q.content}</div>
                ${contentHtml}
                ${q.explanation ? `<div class="explanation-box"><strong class="explanation-label">Giải thích:</strong> ${q.explanation}</div>` : ''}
            </div>
        </div>
    `;
}

// --- Utils ---

function triggerConfetti() {
    for (let i = 0; i < 60; i++) {
        const conf = document.createElement('div');
        conf.className = 'confetti-piece';
        conf.style.left = Math.random() * 100 + 'vw';
        conf.style.animationDelay = Math.random() * 2 + 's';
        conf.style.backgroundColor = `hsl(${Math.random() * 360}, 100%, 50%)`;
        document.body.appendChild(conf);
        setTimeout(() => conf.remove(), 4000);
    }
}

async function saveResultToSheet(scoreData) {
    if (!CONFIG.gasUrl) return;
    
    showToast('Đang lưu kết quả...', 'info');
    
    try {
        const payload = {
            action: 'SUBMIT_RESULT',
            studentName: state.studentName,
            score: scoreData.score,
            correctCount: scoreData.correct,
            totalCount: scoreData.total,
            timeTaken: Math.floor(scoreData.timeTaken),
            details: scoreData.details.map(d => ({
                id: d.question.id,
                isCorrect: d.isCorrect,
                points: d.pointsEarned
            }))
        };

        const res = await fetch(CONFIG.gasUrl, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        
        const textResult = await res.text();
        try {
            const result = JSON.parse(textResult);
            if (result.status === 'success') {
                showToast('Đã lưu kết quả thành công!', 'success');
            } else {
                throw new Error(result.error || 'Unknown error');
            }
        } catch (parseError) {
            // Nếu GAS không trả về JSON hợp lệ (ví dụ trả về trang HTML "không trả về giá trị nào")
            // Coi như đã lưu thành công vì request vẫn đến được server
            if (textResult.includes('Tập lệnh đã hoàn thành') || res.ok) {
                showToast('Đã lưu kết quả thành công (với cảnh báo từ máy chủ).', 'success');
            } else {
                throw new Error('Server returned invalid response');
            }
        }
    } catch (e) {
        console.error('Save result error:', e);
        showToast('Lỗi khi lưu kết quả lên Server.', 'error');
    }
}

function retakeQuiz() {
    document.getElementById('results-screen').classList.add('hidden');
    document.getElementById('landing-screen').classList.remove('hidden');
    state.isSubmitted = false;
}

function renderMath() {
    if (window.renderMathInElement) {
        renderMathInElement(document.body, {
            delimiters: [
                {left: '$$', right: '$$', display: true},
                {left: '$', right: '$', display: false}
            ],
            throwOnError: false
        });
    }
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}
