const STORAGE_KEY = 'mathPracticeQuestions';
let currentQuestions = [];
let editingId = null;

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


const TOPIC_LABELS = {
    'cong-phan-so': 'Cộng phân số',
    'tru-phan-so': 'Trừ phân số',
    'nhan-phan-so': 'Nhân phân số',
    'chia-phan-so': 'Chia phân số',
    'so-sanh-phan-so': 'So sánh phân số',
    'rut-gon-phan-so': 'Rút gọn phân số',
    'hon-so': 'Hỗn số',
    'phan-so-cua-so': 'Phân số của một số',
    'doi-phan-so-thap-phan': 'Phân số - Thập phân',
    'bai-toan-thuc-te': 'Bài toán thực tế'
};

const TYPE_LABELS = { multiple_choice: 'Trắc nghiệm', true_false: 'Đúng sai', short_answer: 'Trả lời ngắn' };
const DIFFICULTY_LABELS = { easy: 'Dễ', medium: 'TB', hard: 'Khó' };

document.addEventListener('DOMContentLoaded', init);

async function init() {
    await loadQuestions();
    
    // Setup event listeners
    document.getElementById('filter-topic').addEventListener('change', renderQuestionList);
    document.getElementById('filter-type').addEventListener('change', renderQuestionList);
    document.getElementById('filter-difficulty').addEventListener('change', renderQuestionList);
    
    document.getElementById('add-btn').addEventListener('click', openAddModal);
    document.getElementById('modal-close').addEventListener('click', closeQuestionModal);
    document.getElementById('modal-cancel').addEventListener('click', closeQuestionModal);
    document.getElementById('modal-save').addEventListener('click', saveQuestion);
    
    document.getElementById('export-btn').addEventListener('click', exportJSON);
    document.getElementById('import-btn').addEventListener('click', () => document.getElementById('import-file').click());
    document.getElementById('import-file').addEventListener('change', importJSON);
    
    document.getElementById('ai-btn').addEventListener('click', () => {
        document.getElementById('ai-modal').classList.add('active');
    });
    document.getElementById('ai-modal-close').addEventListener('click', () => {
        document.getElementById('ai-modal').classList.remove('active');
    });
    document.getElementById('ai-generate-prompt').addEventListener('click', generateAIPrompt);
    document.getElementById('ai-copy-prompt').addEventListener('click', copyAIPrompt);
    document.getElementById('ai-import-btn').addEventListener('click', importAIResponse);
    
    document.getElementById('q-type').addEventListener('change', (e) => renderDynamicFields(e.target.value));
    
    const debouncePreview = debounce(updatePreview, 300);
    document.getElementById('q-content').addEventListener('input', debouncePreview);
    document.getElementById('dynamic-fields').addEventListener('input', debouncePreview);
    
    renderQuestionList();
    populateTopicFilter();
}

async function loadQuestions() {
    showToast('Đang kết nối tới máy chủ Google...', 'info');
    try {
        const res = await fetch(CONFIG.gasUrl);
        if (res.ok) {
            const data = await res.json();
            currentQuestions = normalizeQuestions(data.questions || []);
            if (currentQuestions.length === 0) {
                // Thử load dự phòng nếu server trống
                const fbRes = await fetch('data/questions.json');
                const fbData = await fbRes.json();
                currentQuestions = normalizeQuestions(fbData.questions || fbData || []);
                showToast('Không có dữ liệu trên máy chủ. Đã tải dữ liệu mẫu.', 'info');
            } else {
                showToast('Đã tải dữ liệu thành công', 'success');
            }
        } else {
            throw new Error('Server error');
        }
    } catch (e) {
        console.error('Error fetching questions', e);
        showToast('Lỗi tải dữ liệu. Hãy kiểm tra kết nối mạng hoặc thử lại.', 'error');
        // Thử load dự phòng
        try {
            const fbRes = await fetch('data/questions.json');
            const fbData = await fbRes.json();
            currentQuestions = normalizeQuestions(fbData.questions || fbData || []);
        } catch(err){}
    }
}

// Gọi API POST tới Google Apps Script
async function postToGas(payload) {
    try {
        // Lưu ý: fetch tới GAS phải gửi bằng text/plain để tránh CORS preflight OPTIONS
        const res = await fetch(CONFIG.gasUrl, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        return await res.json();
    } catch(e) {
        console.error(e);
        showToast('Lỗi đồng bộ dữ liệu với máy chủ!', 'error');
        throw e;
    }
}

function renderQuestionList() {
    const listEl = document.getElementById('question-list');
    const emptyEl = document.getElementById('empty-state');
    
    const filterTopic = document.getElementById('filter-topic').value;
    const filterType = document.getElementById('filter-type').value;
    const filterDiff = document.getElementById('filter-difficulty').value;
    
    const filtered = currentQuestions.filter(q => {
        if (filterTopic && q.topic !== filterTopic) return false;
        if (filterType && q.type !== filterType) return false;
        if (filterDiff && q.difficulty !== filterDiff) return false;
        return true;
    });
    
    if (filtered.length === 0) {
        listEl.innerHTML = '';
        emptyEl.classList.remove('hidden');
    } else {
        emptyEl.classList.add('hidden');
        listEl.innerHTML = filtered.map(q => {
            const badgeType = {
                multiple_choice: 'badge-accent',
                true_false: 'badge-warning',
                short_answer: 'badge-success'
            }[q.type] || 'badge-primary';
            
            const badgeDiff = {
                easy: 'badge-success',
                medium: 'badge-warning',
                hard: 'badge-danger'
            }[q.difficulty] || 'badge-primary';
            
            const previewText = q.content.replace(/<[^>]*>?/gm, '').substring(0, 100);
            
            return `
            <div class="question-list-item">
                <div class="q-id">${q.id}</div>
                <div class="q-preview">${previewText}</div>
                <div class="q-meta">
                    <span class="badge ${badgeType}">${TYPE_LABELS[q.type] || q.type}</span>
                    <span class="badge ${badgeDiff}">${DIFFICULTY_LABELS[q.difficulty] || q.difficulty}</span>
                </div>
                <div class="q-actions">
                    <button type="button" class="btn btn-ghost btn-icon" onclick="openEditModal('${q.id}')">✏️</button>
                    <button type="button" class="btn btn-ghost btn-icon" onclick="deleteQuestion('${q.id}')">🗑️</button>
                </div>
            </div>`;
        }).join('');
    }
    
    updateStats();
    renderMath();
}

function populateTopicFilter() {
    const filter = document.getElementById('filter-topic');
    const uniqueTopics = [...new Set(currentQuestions.map(q => q.topic))];
    uniqueTopics.forEach(t => {
        const label = TOPIC_LABELS[t] || t;
        if (!Array.from(filter.options).find(opt => opt.value === t)) {
            const opt = document.createElement('option');
            opt.value = t;
            opt.textContent = label;
            filter.appendChild(opt);
        }
    });
}

function updateStats() {
    document.getElementById('stat-total').textContent = currentQuestions.length;
    document.getElementById('stat-mc').textContent = currentQuestions.filter(q => q.type === 'multiple_choice').length;
    document.getElementById('stat-tf').textContent = currentQuestions.filter(q => q.type === 'true_false').length;
    document.getElementById('stat-sa').textContent = currentQuestions.filter(q => q.type === 'short_answer').length;
}

function openAddModal() {
    document.getElementById('modal-title').textContent = 'Thêm câu hỏi';
    document.getElementById('question-form').reset();
    editingId = null;
    renderDynamicFields(document.getElementById('q-type').value);
    document.getElementById('preview-box').innerHTML = 'Nhập nội dung để xem trước...';
    document.getElementById('question-modal').classList.add('active');
}

window.openEditModal = function(id) {
    const q = currentQuestions.find(x => x.id === id);
    if (!q) return;
    
    editingId = id;
    document.getElementById('modal-title').textContent = 'Sửa câu hỏi';
    
    document.getElementById('q-topic').value = q.topic;
    document.getElementById('q-type').value = q.type;
    document.getElementById('q-difficulty').value = q.difficulty;
    document.getElementById('q-content').value = q.content;
    document.getElementById('q-explanation').value = q.explanation || '';
    
    renderDynamicFields(q.type, q);
    updatePreview();
    document.getElementById('question-modal').classList.add('active');
};

function closeQuestionModal() {
    document.getElementById('question-modal').classList.remove('active');
}

window.toggleCorrect = function(index) {
    document.querySelectorAll('.correct-toggle').forEach(btn => btn.classList.remove('active'));
    const btn = document.querySelector(`.correct-toggle[data-index="${index}"]`);
    if(btn) btn.classList.add('active');
    btn.dataset.correct = "true";
};

window.toggleTFAnswer = function(index, value) {
    const parent = document.querySelector(`.tf-toggle[data-index="${index}"]`);
    if (parent) {
        parent.querySelectorAll('button').forEach(b => {
            b.classList.remove('active-true', 'active-false');
        });
        const btn = parent.querySelector(`button[data-value="${value}"]`);
        if(btn) {
            btn.classList.add(value ? 'active-true' : 'active-false');
        }
        parent.dataset.answer = value;
    }
};

function renderDynamicFields(type, data = null) {
    const container = document.getElementById('dynamic-fields');
    let html = '';
    
    if (type === 'multiple_choice') {
        const options = data?.options || ['', '', '', ''];
        const correctIndex = data?.correctAnswer !== undefined ? data.correctAnswer : 0;
        
        html = '<label>Các phương án (đánh dấu đáp án đúng)</label>';
        options.forEach((opt, i) => {
            const letter = String.fromCharCode(65 + i);
            const active = i === correctIndex ? 'active' : '';
            html += `
            <div class="option-field" style="display:flex; gap:10px; margin-bottom:10px; align-items:center;">
                <span>${letter}.</span>
                <input type="text" class="mc-option" data-index="${i}" value="${opt}" placeholder="Phương án ${letter}" style="flex:1;">
                <button type="button" class="btn btn-secondary btn-icon correct-toggle ${active}" data-index="${i}" onclick="toggleCorrect(${i})" ${active ? 'data-correct="true"' : ''}>✓</button>
            </div>`;
        });
    } else if (type === 'true_false') {
        const statements = data?.statements || [
            { text: '', isTrue: true },
            { text: '', isTrue: true },
            { text: '', isTrue: false },
            { text: '', isTrue: false }
        ];
        
        html = '<label>Các mệnh đề</label>';
        statements.forEach((st, i) => {
            const letter = String.fromCharCode(97 + i);
            html += `
            <div class="statement-field" style="display:flex; gap:10px; margin-bottom:10px; align-items:center;">
                <span>${letter})</span>
                <input type="text" class="tf-statement" data-index="${i}" value="${st.text}" placeholder="Mệnh đề ${letter}" style="flex:1;">
                <div class="tf-toggle" data-index="${i}" data-answer="${st.isTrue}" style="display:flex; gap:5px;">
                    <button type="button" class="${st.isTrue ? 'active-true' : ''}" data-value="true" onclick="toggleTFAnswer(${i}, true)">Đ</button>
                    <button type="button" class="${!st.isTrue ? 'active-false' : ''}" data-value="false" onclick="toggleTFAnswer(${i}, false)">S</button>
                </div>
            </div>`;
        });
    } else if (type === 'short_answer') {
        const answer = data?.answer || '';
        const accepted = data?.acceptedAnswers ? data.acceptedAnswers.join(', ') : '';
        html = `
        <div class="form-group">
            <label>Đáp án chính</label>
            <input type="text" id="sa-answer" value="${answer}" placeholder="VD: 3/2">
        </div>
        <div class="form-group">
            <label>Các đáp án chấp nhận (cách nhau bằng dấu phẩy)</label>
            <input type="text" id="sa-accepted" value="${accepted}" placeholder="VD: 3/2, 1.5, 1 1/2">
        </div>`;
    }
    
    container.innerHTML = html;
}

function generateNewId() {
    const ids = currentQuestions.map(q => {
        const match = q.id.match(/^ps(\d+)$/);
        return match ? parseInt(match[1]) : 0;
    });
    const max = ids.length ? Math.max(...ids) : 0;
    return `ps${String(max + 1).padStart(3, '0')}`;
}

function saveQuestion() {
    const type = document.getElementById('q-type').value;
    
    const q = {
        id: editingId || generateNewId(),
        type: type,
        topic: document.getElementById('q-topic').value,
        difficulty: document.getElementById('q-difficulty').value,
        content: document.getElementById('q-content').value,
        explanation: document.getElementById('q-explanation').value
    };
    
    if (!q.content) {
        showToast('Vui lòng nhập nội dung câu hỏi', 'error');
        return;
    }
    
    if (type === 'multiple_choice') {
        const opts = Array.from(document.querySelectorAll('.mc-option')).map(el => el.value);
        if (opts.some(o => !o)) {
            showToast('Vui lòng nhập đầy đủ 4 phương án', 'error');
            return;
        }
        const activeBtn = document.querySelector('.correct-toggle.active');
        if (!activeBtn) {
            showToast('Vui lòng chọn đáp án đúng', 'error');
            return;
        }
        q.options = opts;
        q.correctAnswer = parseInt(activeBtn.dataset.index);
    } else if (type === 'true_false') {
        const statements = [];
        const inputs = Array.from(document.querySelectorAll('.tf-statement'));
        for (let i = 0; i < inputs.length; i++) {
            if (!inputs[i].value) {
                showToast('Vui lòng nhập đầy đủ các mệnh đề', 'error');
                return;
            }
            const parent = document.querySelector(`.tf-toggle[data-index="${i}"]`);
            statements.push({
                text: inputs[i].value,
                isTrue: parent.dataset.answer === 'true'
            });
        }
        q.statements = statements;
    } else if (type === 'short_answer') {
        const ans = document.getElementById('sa-answer').value;
        if (!ans) {
            showToast('Vui lòng nhập đáp án chính', 'error');
            return;
        }
        q.answer = ans;
        const acc = document.getElementById('sa-accepted').value;
        q.acceptedAnswers = acc ? acc.split(',').map(s => s.trim()).filter(s => s) : [ans];
    }
    
    if (editingId) {
        const index = currentQuestions.findIndex(x => x.id === editingId);
        if (index > -1) currentQuestions[index] = q;
    } else {
        currentQuestions.push(q);
    }
    
    // Optimistic update
    closeQuestionModal();
    renderQuestionList();
    populateTopicFilter();
    
    // Sync to GAS
    postToGas({ action: 'SAVE', question: q }).then(() => {
        showToast(editingId ? 'Đã cập nhật câu hỏi trên Server' : 'Đã thêm câu hỏi mới lên Server', 'success');
    });
}

window.deleteQuestion = function(id) {
    if (confirm('Bạn có chắc chắn muốn xoá câu hỏi này?')) {
        // Optimistic update
        currentQuestions = currentQuestions.filter(q => q.id !== id);
        renderQuestionList();
        
        // Sync to GAS
        postToGas({ action: 'DELETE', id: id }).then(() => {
            showToast('Đã xoá câu hỏi trên Server', 'success');
        });
    }
};

function exportJSON() {
    const dataStr = JSON.stringify({ questions: currentQuestions }, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'questions.json';
    a.click();
    URL.revokeObjectURL(url);
}

function importJSON(e) {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(evt) {
        try {
            const data = JSON.parse(evt.target.result);
            const questions = normalizeQuestions(data.questions || data);
            
            if (!Array.isArray(questions)) throw new Error('Format không hợp lệ');
            
            const merge = confirm('Bạn muốn gộp (Merge) với danh sách hiện tại không? Chọn Cancel để Ghi đè (Replace) toàn bộ.');
            if (merge) {
                let added = 0;
                questions.forEach(q => {
                    if (!currentQuestions.find(x => x.id === q.id)) {
                        currentQuestions.push(q);
                        added++;
                    }
                });
                showToast(`Đã thêm ${added} câu hỏi mới. Đang đồng bộ...`, 'info');
            } else {
                currentQuestions = questions;
                showToast(`Đã tải ${questions.length} câu hỏi. Đang đồng bộ...`, 'info');
            }
            
            renderQuestionList();
            populateTopicFilter();
            
            // Sync to GAS
            postToGas({ action: 'IMPORT', questions: questions, mode: merge ? 'merge' : 'replace' }).then(() => {
                showToast('Đã đồng bộ Import lên Server thành công', 'success');
            });
            
        } catch (err) {
            showToast('Lỗi đọc file JSON: ' + err.message, 'error');
        }
        e.target.value = ''; // Reset input
    };
    reader.readAsText(file);
}

function generateAIPrompt() {
    const topic = document.getElementById('ai-topic').value;
    const type = document.getElementById('ai-type').value;
    const count = document.getElementById('ai-count').value;
    const difficulty = document.getElementById('ai-difficulty').value;
    
    let typeDesc = '';
    if (type === 'multiple_choice') typeDesc = 'Loại: Trắc nghiệm 4 đáp án (multiple_choice). Cần có mảng options (4 phần tử) và correctAnswer (index 0-3).';
    else if (type === 'true_false') typeDesc = 'Loại: Đúng sai (true_false). Cần có mảng statements (4 phần tử), mỗi phần tử gồm {text, isTrue}.';
    else if (type === 'short_answer') typeDesc = 'Loại: Trả lời ngắn (short_answer). Cần có answer (string) và acceptedAnswers (mảng string).';
    else typeDesc = 'Loại: Hỗn hợp (multiple_choice, true_false, short_answer). Tuỳ loại mà có cấu trúc phù hợp như trên.';
    
    const prompt = `Tạo ${count} câu hỏi toán học.
Chủ đề: ${TOPIC_LABELS[topic] || topic}
Mức độ: ${DIFFICULTY_LABELS[difficulty] || difficulty}
${typeDesc}

⚠️ LƯU Ý QUAN TRỌNG VỀ ĐỊNH DẠNG JSON & LATEX:
Vì đây là chuỗi JSON, mọi dấu gạch chéo ngược (\\) trong công thức toán KaTeX bắt buộc phải được escape thành 2 dấu (\\\\). 
- ĐỂ PHÂN SỐ TO RÕ: Bắt buộc dùng \\\\dfrac thay vì \\frac.
- KHÔNG viết: \\dfrac, \\right, \\text, \\ne... (sẽ bị lỗi JSON form feed/newline).
- PHẢI viết: \\\\dfrac, \\\\right, \\\\text, \\\\ne...

Yêu cầu định dạng:
Trả về duy nhất 1 mảng JSON, không có markdown hay text dư thừa, ví dụ:
[
  {
    "id": "ps001",
    "topic": "${topic}",
    "type": "multiple_choice",
    "difficulty": "${difficulty === 'mixed' ? 'easy' : difficulty}",
    "content": "Nội dung, công thức toán dùng KaTeX dạng $\\\\dfrac{1}{2}$",
    "options": ["A", "B", "C", "D"],
    "correctAnswer": 0,
    "explanation": "Lời giải chi tiết dạng $\\\\dfrac{1}{2}$"
  }
]`;
    
    document.getElementById('ai-prompt-output').textContent = prompt;
    document.getElementById('ai-prompt-section').style.display = 'block';
}

function copyAIPrompt() {
    const text = document.getElementById('ai-prompt-output').textContent;
    navigator.clipboard.writeText(text).then(() => {
        showToast('Đã copy prompt', 'success');
    }).catch(err => {
        showToast('Không thể copy', 'error');
    });
}

function importAIResponse() {
    let text = document.getElementById('ai-import-area').value;
    
    // Tự động sửa lỗi AI quên escape (ví dụ \dfrac thành \\dfrac)
    // Tìm các dấu \ đơn lẻ (không bị kẹp giữa 2 dấu \ khác, và không phải là \" hoặc \/)
    // và nhân đôi nó lên thành \\ để JSON.parse không bị lỗi Bad escaped character.
    text = text.replace(/(?<!\\)\\(?!["\\/])/g, '\\\\');
    
    try {
        let data = JSON.parse(text);
        if (data.questions) data = data.questions;
        if (!Array.isArray(data)) throw new Error('Dữ liệu phải là mảng JSON');
        
        let validNewQuestions = [];
        let count = 0;
        data.forEach(q => {
            if (!q.id) q.id = generateNewId();
            if (!q.topic) q.topic = 'bai-toan-thuc-te';
            // Validate basic structure
            if (q.content && q.type) {
                currentQuestions.push(q);
                validNewQuestions.push(q);
                count++;
            }
        });
        
        renderQuestionList();
        populateTopicFilter();
        
        document.getElementById('ai-modal').classList.remove('active');
        document.getElementById('ai-import-area').value = '';
        document.getElementById('ai-prompt-section').style.display = 'none';
        
        showToast(`Đã import thành công ${count} câu hỏi. Đang đồng bộ...`, 'info');
        
        if (validNewQuestions.length > 0) {
            postToGas({ action: 'IMPORT', questions: validNewQuestions, mode: 'merge' }).then(() => {
                showToast('Đã đồng bộ AI Import lên Server thành công', 'success');
            });
        }
        
    } catch (err) {
        showToast('Lỗi JSON: ' + err.message, 'error');
    }
}

function debounce(func, timeout = 300) {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => { func.apply(this, args); }, timeout);
    };
}

function updatePreview() {
    const content = document.getElementById('q-content').value;
    const type = document.getElementById('q-type').value;
    const box = document.getElementById('preview-box');
    
    let html = `<div>${content}</div>`;
    
    if (type === 'multiple_choice') {
        const opts = Array.from(document.querySelectorAll('.mc-option')).map(el => el.value);
        html += '<ul style="list-style:none; padding:0; margin-top:10px;">';
        opts.forEach((o, i) => {
            html += `<li>${String.fromCharCode(65 + i)}. ${o}</li>`;
        });
        html += '</ul>';
    } else if (type === 'true_false') {
        const inputs = Array.from(document.querySelectorAll('.tf-statement')).map(el => el.value);
        html += '<ul style="list-style:none; padding:0; margin-top:10px;">';
        inputs.forEach((st, i) => {
            html += `<li>${String.fromCharCode(97 + i)}) ${st}</li>`;
        });
        html += '</ul>';
    }
    
    box.innerHTML = html;
    renderMath();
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

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    
    container.appendChild(toast);
    
    // Trigger reflow
    toast.offsetHeight;
    
    toast.style.opacity = '1';
    
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}
