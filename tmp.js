document.addEventListener('DOMContentLoaded', () => {
    // ------------------- 變數與 DOM 元素宣告 -------------------
    let currentDate = new Date();
    let tasks = [];
    let tagColors = {};
    let currentEditingTaskId = null;
    let temporaryTags = [];
    let hidePopupTimer = null; // 用於延遲隱藏放大框的計時器

    const graphContainer = document.getElementById('graph-container');
    const clusterPopup = document.getElementById('cluster-popup');
    const taskModal = document.getElementById('add-task-modal');
    const calendarModal = document.getElementById('calendar-modal');
    const taskDetailsModal = document.getElementById('task-details-modal');

    // ------------------- 核心邏輯函式 -------------------
    
    function saveData() {
        localStorage.setItem('tasks', JSON.stringify(tasks));
        localStorage.setItem('tagColors', JSON.stringify(tagColors));
    }

    function loadData() {
        tasks = JSON.parse(localStorage.getItem('tasks')) || [];
        tagColors = JSON.parse(localStorage.getItem('tagColors')) || {};
        
        const defaultTags = {
            '工作': '#fcb25e', '娛樂': '#B5DAB7',
            '朋友': '#19647e', '家人': '#FFCF57',
        };
        for (const tag in defaultTags) {
            if (!tagColors.hasOwnProperty(tag)) {
                tagColors[tag] = defaultTags[tag];
            }
        }
    }

    function mapValueToPosition(value, padding = 10) { return padding + (value / 100) * (100 - 2 * padding); }
    function calculateUrgencyPercent(task) { const now = new Date(); const dueDate = new Date(task.dueDate); const totalTime = 30 * 24 * 60 * 60 * 1000; const timeLeft = dueDate - now; if (timeLeft <= 0) return 100; if (timeLeft > totalTime) return 0; return 100 - (timeLeft / totalTime) * 100; }
    
    // ------------------- ▼▼▼ 全新：聚合與渲染邏輯 ▼▼▼ -------------------
    function renderGraph() {
        if (!graphContainer) return;
        graphContainer.innerHTML = '';

        // 步驟 1: 將所有任務轉換為帶有座標的 "dot" 物件
        const dots = tasks.map(task => {
            return {
                x: mapValueToPosition(calculateUrgencyPercent(task)),
                y: mapValueToPosition(task.importance),
                task: task
            };
        });

        // 步驟 2: 呼叫聚合函式，將臨近的點分組
        const clusters = clusterDots(dots);

        // 步驟 3: 遍歷分組結果並渲染
        clusters.forEach(cluster => {
            if (cluster.count === 1) {
                // 情況 A: 如果是單一任務點，正常渲染
                const dot = cluster.items[0];
                const taskDot = document.createElement('div');
                taskDot.className = 'task-dot';
                taskDot.textContent = dot.task.title;
                taskDot.dataset.taskId = dot.task.id;
                taskDot.style.left = `${dot.x}%`;
                taskDot.style.bottom = `${dot.y}%`;
                if (dot.task.tags && dot.task.tags.length > 0) {
                    taskDot.style.backgroundColor = dot.task.tags[0].color;
                }
                taskDot.addEventListener('click', () => openDetailsModal(dot.task.id));
                graphContainer.appendChild(taskDot);
            } else {
                // 情況 B: 如果是聚合點，渲染成聚合樣式
                const clusterDot = document.createElement('div');
                clusterDot.className = 'cluster-dot';
                clusterDot.textContent = cluster.count;
                clusterDot.style.left = `${cluster.x}%`;
                clusterDot.style.bottom = `${cluster.y}%`;

                // 綁定滑鼠移入移出事件
                clusterDot.addEventListener('mouseenter', () => {
                    showClusterPopup(cluster.items, clusterDot);
                });
                clusterDot.addEventListener('mouseleave', () => {
                    hideClusterPopup();
                });

                graphContainer.appendChild(clusterDot);
            }
        });
    }

    // 聚合演算法函式
    function clusterDots(dots, threshold = 40) { // threshold 代表聚合的像素距離門檻
        const clusters = [];
        let clustered = new Array(dots.length).fill(false);
        const graphRect = graphContainer.getBoundingClientRect();

        for (let i = 0; i < dots.length; i++) {
            if (clustered[i]) continue;

            const currentCluster = { items: [dots[i]], x: dots[i].x, y: dots[i].y, count: 1 };
            clustered[i] = true;

            for (let j = i + 1; j < dots.length; j++) {
                if (clustered[j]) continue;

                // 將百分比座標轉換為像素，再計算歐幾里得距離
                const distPx = Math.sqrt(
                    Math.pow((dots[i].x - dots[j].x) / 100 * graphRect.width, 2) +
                    Math.pow((dots[i].y - dots[j].y) / 100 * graphRect.height, 2)
                );

                if (distPx < threshold) {
                    currentCluster.items.push(dots[j]);
                    currentCluster.count++;
                    clustered[j] = true;
                }
            }
            
            if (currentCluster.count > 1) {
                // 如果是聚合點，計算其平均位置
                currentCluster.x = currentCluster.items.reduce((sum, dot) => sum + dot.x, 0) / currentCluster.count;
                currentCluster.y = currentCluster.items.reduce((sum, dot) => sum + dot.y, 0) / currentCluster.count;
            }

            clusters.push(currentCluster);
        }
        return clusters;
    }

    // 顯示放大框函式
    function showClusterPopup(dots, element) {
        clearTimeout(hidePopupTimer); // 取消可能存在的隱藏計時器
        if (!clusterPopup) return;
        
        // 按照權重排序：緊急度 > 重要度
        dots.sort((a, b) => {
            const urgencyA = calculateUrgencyPercent(a.task);
            const urgencyB = calculateUrgencyPercent(b.task);
            if (urgencyB !== urgencyA) {
                return urgencyB - urgencyA; // 緊急度高的排前面
            }
            return b.task.importance - a.task.importance; // 重要度高的排前面
        });

        clusterPopup.innerHTML = '';
        dots.forEach(dot => {
            const itemEl = document.createElement('div');
            itemEl.className = 'popup-task-item';
            
            const color = (dot.task.tags && dot.task.tags.length > 0) ? dot.task.tags[0].color : '#a0aec0';
            
            itemEl.innerHTML = `
                <div class="popup-task-color-dot" style="background-color: ${color};"></div>
                <div class="popup-task-title">${dot.task.title}</div>
                <div class="popup-task-details">${dot.task.dueDate}</div>
            `;
            // 點擊放大框中的任務也可以打開詳情
            itemEl.addEventListener('click', () => {
                openDetailsModal(dot.task.id);
                hideClusterPopup(true); // 立即隱藏
            });
            clusterPopup.appendChild(itemEl);
        });

        const rect = element.getBoundingClientRect();
        const popupRect = clusterPopup.getBoundingClientRect();

        // 定位，並確保不超出視窗邊界
        let top = rect.top + window.scrollY - popupRect.height - 10;
        let left = rect.left + window.scrollX - (popupRect.width / 2) + (rect.width / 2);
        if (top < 0) top = rect.bottom + window.scrollY + 10;
        if (left < 0) left = 5;
        if (left + popupRect.width > window.innerWidth) left = window.innerWidth - popupRect.width - 5;

        clusterPopup.style.left = `${left}px`;
        clusterPopup.style.top = `${top}px`;
        clusterPopup.classList.add('visible');

        // 讓滑鼠可以移入放大框而不會觸發隱藏
        clusterPopup.addEventListener('mouseenter', () => clearTimeout(hidePopupTimer));
        clusterPopup.addEventListener('mouseleave', () => hideClusterPopup());
    }

    // 隱藏放大框函式
    function hideClusterPopup(immediate = false) {
        if (immediate) {
            clusterPopup.classList.remove('visible');
            return;
        }
        hidePopupTimer = setTimeout(() => {
            if (clusterPopup) clusterPopup.classList.remove('visible');
        }, 600); // 延遲 300 毫秒隱藏
    }

    // ------------------- ▲▲▲ 聚合功能邏輯結束 ▲▲▲ -------------------
    
    
    // ------------------- 標籤編輯器 UI 邏輯 -------------------
    function updateTagEditorUI(mode) {
        const predefinedContainer = document.getElementById(`${mode}-predefined-tags`);
        const selectedContainer = document.getElementById(`${mode}-selected-tags`);
        predefinedContainer.innerHTML = '';
        selectedContainer.innerHTML = '';
        for (const tagName in tagColors) {
            const color = tagColors[tagName];
            const optionEl = document.createElement('div');
            optionEl.className = 'tag-option';
            optionEl.textContent = tagName;
            optionEl.style.backgroundColor = color;
            if (temporaryTags.some(t => t.text === tagName)) {
                optionEl.classList.add('selected');
            }
            optionEl.addEventListener('click', () => {
                toggleTagSelection(tagName, color);
                updateTagEditorUI(mode);
            });
            predefinedContainer.appendChild(optionEl);
        }
        temporaryTags.forEach(tag => {
            const selectedEl = document.createElement('span');
            selectedEl.className = 'tag-item';
            selectedEl.textContent = `${tag.text} ×`;
            selectedEl.style.backgroundColor = tag.color;
            selectedEl.addEventListener('click', () => {
                toggleTagSelection(tag.text, tag.color);
                updateTagEditorUI(mode);
            });
            selectedContainer.appendChild(selectedEl);
        });
    }
    function toggleTagSelection(tagName, color) {
        const index = temporaryTags.findIndex(t => t.text === tagName);
        if (index > -1) {
            temporaryTags.splice(index, 1);
        } else {
            temporaryTags.push({ text: tagName, color: color });
        }
    }
    function handleAddCustomTag(mode) {
        const textInput = document.getElementById(`${mode}-custom-tag-text`);
        const colorInput = document.getElementById(`${mode}-custom-tag-color`);
        const tagName = textInput.value.trim();
        if (tagName && !tagColors[tagName]) {
            tagColors[tagName] = colorInput.value;
            saveData();
            toggleTagSelection(tagName, colorInput.value);
            updateTagEditorUI(mode);
            textInput.value = '';
        }
    }

    function openDetailsModal(taskId) { 
        const task = tasks.find(t => t.id === taskId);
        if (!task || !taskDetailsModal) return;
        currentEditingTaskId = taskId;
        document.getElementById('details-title').textContent = task.title;
        document.getElementById('details-due-date').textContent = task.dueDate;
        document.getElementById('details-importance').textContent = task.importance;
        
        // 新增：顯示描述
        const descriptionEl = document.getElementById('details-description');
        descriptionEl.textContent = task.description || '無描述'; // 如果沒有描述，顯示提示文字

        const tagsContainer = document.getElementById('details-tags');
        tagsContainer.innerHTML = '';
        if (task.tags && task.tags.length > 0) {
            task.tags.forEach(tag => {
                const tagEl = document.createElement('span');
                tagEl.className = 'tag-item';
                tagEl.textContent = tag.text;
                tagEl.style.backgroundColor = tag.color;
                tagsContainer.appendChild(tagEl);
            });
        }
        document.getElementById('details-view').style.display = 'block';
        document.getElementById('edit-view').style.display = 'none';
        taskDetailsModal.classList.add('show');
    }
    // ------------------- 事件監聽器 -------------------
    function setupAllEventListeners() {
        const getElement = (id) => document.getElementById(id);

        getElement('add-task-btn').addEventListener('click', () => {
            temporaryTags = [];
            updateTagEditorUI('add');
            getElement('add-task-modal').classList.add('show');
        });
        getElement('close-task-modal').addEventListener('click', () => getElement('add-task-modal').classList.remove('show'));
        
        getElement('add-custom-tag-btn').addEventListener('click', () => handleAddCustomTag('add'));
        
        getElement('task-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const newTask = {
                id: Date.now(),
                title: getElement('task-title').value,
                description: getElement('task-description').value, // 新增：讀取描述
                dueDate: getElement('task-due-date').value,
                importance: parseInt(getElement('task-importance').value),
                tags: [...temporaryTags]
            };
            tasks.push(newTask);
            saveData();
            renderGraph();
            getElement('task-form').reset();
            getElement('importance-value').textContent = '50';
            getElement('add-task-modal').classList.remove('show');
        });

        const importanceSlider = getElement('task-importance');
        const importanceValueSpan = getElement('importance-value');
        if (importanceSlider && importanceValueSpan) {
            importanceSlider.addEventListener('input', (e) => {
                importanceValueSpan.textContent = e.target.value;
            });
        }

        getElement('edit-task-btn').addEventListener('click', () => {
            const task = tasks.find(t => t.id === currentEditingTaskId);
            if (!task) return;
            getElement('edit-task-title').value = task.title;
            getElement('edit-task-description').value = task.description || ''; // 新增：填入描述
            getElement('edit-task-due-date').value = task.dueDate;
            getElement('edit-task-importance').value = task.importance;
            getElement('edit-importance-value').textContent = task.importance;
            temporaryTags = task.tags ? [...task.tags] : [];
            updateTagEditorUI('edit');
            getElement('details-view').style.display = 'none';
            getElement('edit-view').style.display = 'block';
        });

        const editImportanceSlider = getElement('edit-task-importance');
        const editImportanceValueSpan = getElement('edit-importance-value');
        if (editImportanceSlider && editImportanceValueSpan) {
            editImportanceSlider.addEventListener('input', (e) => {
                editImportanceValueSpan.textContent = e.target.value;
            });
        }

        getElement('edit-custom-tag-btn').addEventListener('click', () => handleAddCustomTag('edit'));
        
        getElement('edit-task-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const taskIndex = tasks.findIndex(t => t.id === currentEditingTaskId);
            if (taskIndex === -1) return;
            tasks[taskIndex].title = getElement('edit-task-title').value;
            tasks[taskIndex].description = getElement('edit-task-description').value; // 新增：更新描述
            tasks[taskIndex].dueDate = getElement('edit-task-due-date').value;
            tasks[taskIndex].importance = parseInt(getElement('edit-task-importance').value);
            tasks[taskIndex].tags = [...temporaryTags];
            saveData();
            renderGraph();
            getElement('task-details-modal').classList.remove('show');
        });

        getElement('delete-task-btn').addEventListener('click', () => {
            if (currentEditingTaskId === null) return;
            tasks = tasks.filter(t => t.id !== currentEditingTaskId);
            saveData();
            renderGraph();
            getElement('task-details-modal').classList.remove('show');
            currentEditingTaskId = null;
        });
        
        getElement('show-calendar-btn').addEventListener('click', () => { renderCalendar(); if (calendarModal) calendarModal.classList.add('show'); });
        getElement('close-calendar-modal').addEventListener('click', () => { if (calendarModal) calendarModal.classList.remove('show'); });
        getElement('close-details-modal').addEventListener('click', () => { if (taskDetailsModal) taskDetailsModal.classList.remove('show'); });
        window.addEventListener('click', (e) => {
            if (e.target === taskModal) taskModal.classList.remove('show');
            if (e.target === calendarModal) calendarModal.classList.remove('show');
            if (e.target === taskDetailsModal) taskDetailsModal.classList.remove('show');
        });
    }

    // ------------------- 程式初始化 -------------------
    loadData();
    renderGraph();
    // 重新繪製視窗大小改變時的圖表，確保聚合點位置正確
    window.addEventListener('resize', renderGraph); 
    setupAllEventListeners();
});

document.addEventListener('DOMContentLoaded', () => {
    let currentDate = new Date();
    let tasks = [];
    let tagColors = {};
    let currentEditingTaskId = null;
    let temporaryTags = [];
    let hidePopupTimer = null;

    const graphContainer = document.getElementById('graph-container');
    const clusterPopup = document.getElementById('cluster-popup');
    const taskModal = document.getElementById('add-task-modal');
    const calendarModal = document.getElementById('calendar-modal');
    const taskDetailsModal = document.getElementById('task-details-modal');

    function saveData() { localStorage.setItem('tasks', JSON.stringify(tasks)); localStorage.setItem('tagColors', JSON.stringify(tagColors)); }
    function loadData() { tasks = JSON.parse(localStorage.getItem('tasks')) || []; tagColors = JSON.parse(localStorage.getItem('tagColors')) || {}; const defaultTags = { '工作': '#fcb25e', '娛樂': '#B5DAB7', '朋友': '#19647e', '家人': '#FFCF57' }; for (const tag in defaultTags) { if (!tagColors.hasOwnProperty(tag)) { tagColors[tag] = defaultTags[tag]; } } }
    function mapValueToPosition(value, padding = 10) { return padding + (value / 100) * (100 - 2 * padding); }
    function calculateUrgencyPercent(task) { const now = new Date(); const dueDate = new Date(task.dueDate); const totalTime = 30 * 24 * 60 * 60 * 1000; const timeLeft = dueDate - now; if (timeLeft <= 0) return 100; if (timeLeft > totalTime) return 0; return 100 - (timeLeft / totalTime) * 100; }

    function renderGraph() { if (!graphContainer) return; graphContainer.innerHTML = ''; const dots = tasks.map(task => ({ x: mapValueToPosition(calculateUrgencyPercent(task)), y: mapValueToPosition(task.importance), task: task })); const clusters = clusterDots(dots); clusters.forEach(cluster => { if (cluster.count === 1) { const dot = cluster.items[0]; const taskDot = document.createElement('div'); taskDot.className = 'task-dot'; taskDot.textContent = dot.task.title; taskDot.dataset.taskId = dot.task.id; taskDot.style.left = `${dot.x}%`; taskDot.style.bottom = `${dot.y}%`; if (dot.task.tags && dot.task.tags.length > 0) { taskDot.style.backgroundColor = dot.task.tags[0].color; } taskDot.addEventListener('click', () => openDetailsModal(dot.task.id)); graphContainer.appendChild(taskDot); } else { const clusterDot = document.createElement('div'); clusterDot.className = 'cluster-dot'; clusterDot.textContent = cluster.count; clusterDot.style.left = `${cluster.x}%`; clusterDot.style.bottom = `${cluster.y}%`; clusterDot.addEventListener('mouseenter', () => showClusterPopup(cluster.items, clusterDot)); clusterDot.addEventListener('mouseleave', () => hideClusterPopup()); graphContainer.appendChild(clusterDot); } }); }
    function clusterDots(dots, threshold = 40) { const clusters = []; let clustered = new Array(dots.length).fill(false); const graphRect = graphContainer.getBoundingClientRect(); for (let i = 0; i < dots.length; i++) { if (clustered[i]) continue; const currentCluster = { items: [dots[i]], x: dots[i].x, y: dots[i].y, count: 1 }; clustered[i] = true; for (let j = i + 1; j < dots.length; j++) { if (clustered[j]) continue; const distPx = Math.sqrt(Math.pow((dots[i].x - dots[j].x) / 100 * graphRect.width, 2) + Math.pow((dots[i].y - dots[j].y) / 100 * graphRect.height, 2)); if (distPx < threshold) { currentCluster.items.push(dots[j]); currentCluster.count++; clustered[j] = true; } } if (currentCluster.count > 1) { currentCluster.x = currentCluster.items.reduce((sum, dot) => sum + dot.x, 0) / currentCluster.count; currentCluster.y = currentCluster.items.reduce((sum, dot) => sum + dot.y, 0) / currentCluster.count; } clusters.push(currentCluster); } return clusters; }
    function showClusterPopup(dots, element) { clearTimeout(hidePopupTimer); if (!clusterPopup) return; dots.sort((a, b) => { const urgencyA = calculateUrgencyPercent(a.task); const urgencyB = calculateUrgencyPercent(b.task); if (urgencyB !== urgencyA) { return urgencyB - urgencyA; } return b.task.importance - a.task.importance; }); clusterPopup.innerHTML = ''; dots.forEach(dot => { const itemEl = document.createElement('div'); itemEl.className = 'popup-task-item'; const color = (dot.task.tags && dot.task.tags.length > 0) ? dot.task.tags[0].color : '#a0aec0'; itemEl.innerHTML = `<div class="popup-task-color-dot" style="background-color: ${color};"></div><div class="popup-task-title">${dot.task.title}</div><div class="popup-task-details">${dot.task.dueDate}</div>`; itemEl.addEventListener('click', () => { openDetailsModal(dot.task.id); hideClusterPopup(true); }); clusterPopup.appendChild(itemEl); }); const rect = element.getBoundingClientRect(); const popupRect = clusterPopup.getBoundingClientRect(); let top = rect.top + window.scrollY - popupRect.height - 10; let left = rect.left + window.scrollX - (popupRect.width / 2) + (rect.width / 2); if (top < 0) top = rect.bottom + window.scrollY + 10; if (left < 0) left = 5; if (left + popupRect.width > window.innerWidth) left = window.innerWidth - popupRect.width - 5; clusterPopup.style.left = `${left}px`; clusterPopup.style.top = `${top}px`; clusterPopup.classList.add('visible'); clusterPopup.addEventListener('mouseenter', () => clearTimeout(hidePopupTimer)); clusterPopup.addEventListener('mouseleave', () => hideClusterPopup()); }
    function hideClusterPopup(immediate = false) { if (immediate) { clusterPopup.classList.remove('visible'); return; } hidePopupTimer = setTimeout(() => { if (clusterPopup) clusterPopup.classList.remove('visible'); }, 300); }
    function updateTagEditorUI(mode) { const predefinedContainer = document.getElementById(`${mode}-predefined-tags`); const selectedContainer = document.getElementById(`${mode}-selected-tags`); predefinedContainer.innerHTML = ''; selectedContainer.innerHTML = ''; for (const tagName in tagColors) { const color = tagColors[tagName]; const optionEl = document.createElement('div'); optionEl.className = 'tag-option'; optionEl.textContent = tagName; optionEl.style.backgroundColor = color; if (temporaryTags.some(t => t.text === tagName)) { optionEl.classList.add('selected'); } optionEl.addEventListener('click', () => { toggleTagSelection(tagName, color); updateTagEditorUI(mode); }); predefinedContainer.appendChild(optionEl); } temporaryTags.forEach(tag => { const selectedEl = document.createElement('span'); selectedEl.className = 'tag-item'; selectedEl.textContent = `${tag.text} ×`; selectedEl.style.backgroundColor = tag.color; selectedEl.addEventListener('click', () => { toggleTagSelection(tag.text, tag.color); updateTagEditorUI(mode); }); selectedContainer.appendChild(selectedEl); }); }
    function toggleTagSelection(tagName, color) { const index = temporaryTags.findIndex(t => t.text === tagName); if (index > -1) { temporaryTags.splice(index, 1); } else { temporaryTags.push({ text: tagName, color: color }); } }
    function handleAddCustomTag(mode) { const textInput = document.getElementById(`${mode}-custom-tag-text`); const colorInput = document.getElementById(`${mode}-custom-tag-color`); const tagName = textInput.value.trim(); if (tagName && !tagColors[tagName]) { tagColors[tagName] = colorInput.value; saveData(); toggleTagSelection(tagName, colorInput.value); updateTagEditorUI(mode); textInput.value = ''; } }
    function openDetailsModal(taskId) { const task = tasks.find(t => t.id === taskId); if (!task || !taskDetailsModal) return; currentEditingTaskId = taskId; document.getElementById('details-title').textContent = task.title; document.getElementById('details-due-date').textContent = task.dueDate; document.getElementById('details-importance').textContent = task.importance; const descriptionEl = document.getElementById('details-description'); descriptionEl.textContent = task.description || '無描述'; const tagsContainer = document.getElementById('details-tags'); tagsContainer.innerHTML = ''; if (task.tags && task.tags.length > 0) { task.tags.forEach(tag => { const tagEl = document.createElement('span'); tagEl.className = 'tag-item'; tagEl.textContent = tag.text; tagEl.style.backgroundColor = tag.color; tagsContainer.appendChild(tagEl); }); } document.getElementById('details-view').style.display = 'block'; document.getElementById('edit-view').style.display = 'none'; taskDetailsModal.classList.add('show'); }
    function renderCalendar() {
        // 防禦性檢查，確保月曆的 DOM 元素存在
        const monthYearElement = document.getElementById('current-month-year');
        const daysGrid = document.getElementById('days-grid');
        if (!daysGrid || !monthYearElement) {
            console.error("月曆 DOM 元素找不到！");
            return;
        }

        const year = currentDate.getFullYear();
        const month = currentDate.getMonth(); // 0-11
        monthYearElement.textContent = `${year}年 ${month + 1}月`;
        daysGrid.innerHTML = ''; // 清空舊的日期

        // 計算繪製月曆需要的資訊
        const firstDayOfMonth = new Date(year, month, 1).getDay(); // 當月第一天是星期幾 (0=週日)
        const lastDateOfMonth = new Date(year, month + 1, 0).getDate(); // 當月最後一天是幾號
        const lastDateOfPrevMonth = new Date(year, month, 0).getDate(); // 上個月最後一天是幾號

        // 步驟 1: 填補上個月的尾巴
        for (let i = firstDayOfMonth; i > 0; i--) {
            const dayElement = document.createElement('div');
            dayElement.classList.add('prev-month-day');
            dayElement.textContent = lastDateOfPrevMonth - i + 1;
            daysGrid.appendChild(dayElement);
        }

        // 步驟 2: 填入本月的每一天
        for (let i = 1; i <= lastDateOfMonth; i++) {
            const dayElement = document.createElement('div');
            const dayNumber = document.createElement('span');
            dayNumber.textContent = i;
            dayElement.appendChild(dayNumber);
            
            // 找出當天有哪些任務
            const tasksOnThisDay = tasks.filter(task => {
                const taskDate = new Date(task.dueDate);
                return taskDate.getFullYear() === year && taskDate.getMonth() === month && taskDate.getDate() === i;
            });

            // 如果當天有任務，顯示一個提示標記
            if (tasksOnThisDay.length > 0) {
                const taskIndicator = document.createElement('div');
                taskIndicator.style.cssText = 'font-size: 0.7em; color: #d9534f; margin-top: 4px;';
                taskIndicator.textContent = `${tasksOnThisDay.length} 個任務`;
                dayElement.appendChild(taskIndicator);
            }

            // 標示今天
            const today = new Date();
            if (i === today.getDate() && month === today.getMonth() && year === today.getFullYear()) {
                dayElement.classList.add('today');
            }
            daysGrid.appendChild(dayElement);
        }
        
        // 步驟 3: 填補下個月的開頭
        const totalDays = daysGrid.children.length;
        const remainingDays = (7 - (totalDays % 7)) % 7; // 計算還需要幾個格子才能補滿最後一周
        for (let i = 1; i <= remainingDays; i++) {
            const dayElement = document.createElement('div');
            dayElement.classList.add('next-month-day');
            dayElement.textContent = i;
            daysGrid.appendChild(dayElement);
        }
    }
    function setupAllEventListeners() { const getElement = (id) => document.getElementById(id); getElement('add-task-btn').addEventListener('click', () => { temporaryTags = []; updateTagEditorUI('add'); getElement('add-task-modal').classList.add('show'); }); getElement('close-task-modal').addEventListener('click', () => getElement('add-task-modal').classList.remove('show')); getElement('add-custom-tag-btn').addEventListener('click', () => handleAddCustomTag('add')); getElement('task-form').addEventListener('submit', (e) => { e.preventDefault(); const newTask = { id: Date.now(), title: getElement('task-title').value, description: getElement('task-description').value, dueDate: getElement('task-due-date').value, importance: parseInt(getElement('task-importance').value), tags: [...temporaryTags] }; tasks.push(newTask); saveData(); renderGraph(); getElement('task-form').reset(); getElement('importance-value').textContent = '50'; getElement('add-task-modal').classList.remove('show'); }); const importanceSlider = getElement('task-importance'); const importanceValueSpan = getElement('importance-value'); if (importanceSlider && importanceValueSpan) { importanceSlider.addEventListener('input', (e) => { importanceValueSpan.textContent = e.target.value; }); } getElement('edit-task-btn').addEventListener('click', () => { const task = tasks.find(t => t.id === currentEditingTaskId); if (!task) return; getElement('edit-task-title').value = task.title; getElement('edit-task-description').value = task.description || ''; getElement('edit-task-due-date').value = task.dueDate; getElement('edit-task-importance').value = task.importance; getElement('edit-importance-value').textContent = task.importance; temporaryTags = task.tags ? [...task.tags] : []; updateTagEditorUI('edit'); getElement('details-view').style.display = 'none'; getElement('edit-view').style.display = 'block'; }); const editImportanceSlider = getElement('edit-task-importance'); const editImportanceValueSpan = getElement('edit-importance-value'); if (editImportanceSlider && editImportanceValueSpan) { editImportanceSlider.addEventListener('input', (e) => { editImportanceValueSpan.textContent = e.target.value; }); } getElement('edit-custom-tag-btn').addEventListener('click', () => handleAddCustomTag('edit')); getElement('edit-task-form').addEventListener('submit', (e) => { e.preventDefault(); const taskIndex = tasks.findIndex(t => t.id === currentEditingTaskId); if (taskIndex === -1) return; tasks[taskIndex].title = getElement('edit-task-title').value; tasks[taskIndex].description = getElement('edit-task-description').value; tasks[taskIndex].dueDate = getElement('edit-task-due-date').value; tasks[taskIndex].importance = parseInt(getElement('edit-task-importance').value); tasks[taskIndex].tags = [...temporaryTags]; saveData(); renderGraph(); getElement('task-details-modal').classList.remove('show'); }); getElement('delete-task-btn').addEventListener('click', () => { if (currentEditingTaskId === null) return; tasks = tasks.filter(t => t.id !== currentEditingTaskId); saveData(); renderGraph(); getElement('task-details-modal').classList.remove('show'); currentEditingTaskId = null; }); getElement('show-calendar-btn').addEventListener('click', () => { renderCalendar(); if (calendarModal) calendarModal.classList.add('show'); }); getElement('close-calendar-modal').addEventListener('click', () => { if (calendarModal) calendarModal.classList.remove('show'); }); getElement('close-details-modal').addEventListener('click', () => { if (taskDetailsModal) taskDetailsModal.classList.remove('show'); }); window.addEventListener('click', (e) => { if (e.target === taskModal) taskModal.classList.remove('show'); if (e.target === calendarModal) calendarModal.classList.remove('show'); if (e.target === taskDetailsModal) taskDetailsModal.classList.remove('show'); }); }

    loadData();
    renderGraph();
    window.addEventListener('resize', renderGraph);
    setupAllEventListeners();
});