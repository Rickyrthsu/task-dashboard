document.addEventListener('DOMContentLoaded', () => {
    // ------------------- 變數與 DOM 元素宣告 -------------------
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
    function calculateUrgencyPercent(task) { const now = new Date(); const dueDate = new Date(task.dueDate + "T23:59:59"); const totalTime = 30 * 24 * 60 * 60 * 1000; const timeLeft = dueDate - now; if (timeLeft <= 0) return 100; if (timeLeft > totalTime) return 0; return 100 - (timeLeft / totalTime) * 100; }
    
    function renderGraph() {
        if (!graphContainer) return;
        graphContainer.innerHTML = ''; 
        const dots = tasks.map(task => ({ x: mapValueToPosition(calculateUrgencyPercent(task)), y: mapValueToPosition(task.importance), task: task }));
        const clusters = clusterDots(dots);
        clusters.forEach(cluster => {
            if (cluster.count === 1) {
                const dot = cluster.items[0];
                const taskDot = document.createElement('div');
                taskDot.className = 'task-dot';
                taskDot.textContent = dot.task.title;
                taskDot.dataset.taskId = dot.task.id;
                taskDot.style.left = `${dot.x}%`;
                taskDot.style.bottom = `${dot.y}%`;
                const isOverdue = new Date(dot.task.dueDate + "T23:59:59") < new Date();
                if (isOverdue) { taskDot.style.backgroundColor = '#CF4356'; } 
                else if (dot.task.tags && dot.task.tags.length > 0) { taskDot.style.backgroundColor = dot.task.tags[0].color; }
                taskDot.addEventListener('click', () => openDetailsModal(dot.task.id));
                graphContainer.appendChild(taskDot);
            } else {
                const clusterDot = document.createElement('div');
                clusterDot.className = 'cluster-dot';
                clusterDot.textContent = cluster.count;
                clusterDot.style.left = `${cluster.x}%`;
                clusterDot.style.bottom = `${cluster.y}%`;
                clusterDot.addEventListener('mouseenter', () => showClusterPopup(cluster.items, clusterDot));
                clusterDot.addEventListener('mouseleave', () => hideClusterPopup());
                graphContainer.appendChild(clusterDot);
            }
        });
    }

    function clusterDots(dots, threshold = 40) {
        const clusters = [];
        let clustered = new Array(dots.length).fill(false);
        if (!graphContainer) return clusters;
        const graphRect = graphContainer.getBoundingClientRect();
        for (let i = 0; i < dots.length; i++) {
            if (clustered[i]) continue;
            const currentCluster = { items: [dots[i]], x: dots[i].x, y: dots[i].y, count: 1 };
            clustered[i] = true;
            for (let j = i + 1; j < dots.length; j++) {
                if (clustered[j]) continue;
                const distPx = Math.sqrt(Math.pow((dots[i].x - dots[j].x) / 100 * graphRect.width, 2) + Math.pow((dots[i].y - dots[j].y) / 100 * graphRect.height, 2));
                if (distPx < threshold) {
                    currentCluster.items.push(dots[j]);
                    currentCluster.count++;
                    clustered[j] = true;
                }
            }
            if (currentCluster.count > 1) {
                currentCluster.x = currentCluster.items.reduce((sum, dot) => sum + dot.x, 0) / currentCluster.count;
                currentCluster.y = currentCluster.items.reduce((sum, dot) => sum + dot.y, 0) / currentCluster.count;
            }
            clusters.push(currentCluster);
        }
        return clusters;
    }

    function showClusterPopup(dots, element) {
        clearTimeout(hidePopupTimer);
        if (!clusterPopup) return;
        dots.sort((a, b) => { const urgencyA = calculateUrgencyPercent(a.task); const urgencyB = calculateUrgencyPercent(b.task); if (urgencyB !== urgencyA) { return urgencyB - urgencyA; } return b.task.importance - a.task.importance; });
        clusterPopup.innerHTML = '';
        dots.forEach(dot => {
            const itemEl = document.createElement('div');
            itemEl.className = 'popup-task-item';
            const isOverdue = new Date(dot.task.dueDate + "T23:59:59") < new Date();
            let color = '#a0aec0';
            if (isOverdue) { color = '#CF4356'; } 
            else if (dot.task.tags && dot.task.tags.length > 0) { color = dot.task.tags[0].color; }
            itemEl.innerHTML = `<div class="popup-task-color-dot" style="background-color: ${color};"></div><div class="popup-task-title">${dot.task.title}</div><div class="popup-task-details">${dot.task.dueDate}</div>`;
            itemEl.addEventListener('click', () => { openDetailsModal(dot.task.id); hideClusterPopup(true); });
            clusterPopup.appendChild(itemEl);
        });
        const rect = element.getBoundingClientRect();
        const popupRect = clusterPopup.getBoundingClientRect();
        let top = rect.top + window.scrollY - popupRect.height - 10;
        let left = rect.left + window.scrollX - (popupRect.width / 2) + (rect.width / 2);
        if (top < 0) top = rect.bottom + window.scrollY + 10;
        if (left < 0) left = 5;
        if (left + popupRect.width > window.innerWidth) left = window.innerWidth - popupRect.width - 5;
        clusterPopup.style.left = `${left}px`;
        clusterPopup.style.top = `${top}px`;
        clusterPopup.classList.add('visible');
        clusterPopup.addEventListener('mouseenter', () => clearTimeout(hidePopupTimer));
        clusterPopup.addEventListener('mouseleave', () => hideClusterPopup());
    }

    function hideClusterPopup(immediate = false) {
        if (immediate) { clusterPopup.classList.remove('visible'); return; }
        hidePopupTimer = setTimeout(() => { if (clusterPopup) clusterPopup.classList.remove('visible'); }, 300);
    }

    function updateTagEditorUI(mode) {
        const predefinedContainer = document.getElementById(`${mode}-predefined-tags`);
        const selectedContainer = document.getElementById(`${mode}-selected-tags`);
        predefinedContainer.innerHTML = ''; selectedContainer.innerHTML = '';
        for (const tagName in tagColors) { const color = tagColors[tagName]; const optionEl = document.createElement('div'); optionEl.className = 'tag-option'; optionEl.textContent = tagName; optionEl.style.backgroundColor = color; if (temporaryTags.some(t => t.text === tagName)) { optionEl.classList.add('selected'); } optionEl.addEventListener('click', () => { toggleTagSelection(tagName, color); updateTagEditorUI(mode); }); predefinedContainer.appendChild(optionEl); }
        temporaryTags.forEach(tag => { const selectedEl = document.createElement('span'); selectedEl.className = 'tag-item'; selectedEl.textContent = `${tag.text} ×`; selectedEl.style.backgroundColor = tag.color; selectedEl.addEventListener('click', () => { toggleTagSelection(tag.text, tag.color); updateTagEditorUI(mode); }); selectedContainer.appendChild(selectedEl); });
    }

    function toggleTagSelection(tagName, color) { const index = temporaryTags.findIndex(t => t.text === tagName); if (index > -1) { temporaryTags.splice(index, 1); } else { temporaryTags.push({ text: tagName, color: color }); } }
    function handleAddCustomTag(mode) { const textInput = document.getElementById(`${mode}-custom-tag-text`); const colorInput = document.getElementById(`${mode}-custom-tag-color`); const tagName = textInput.value.trim(); if (tagName && !tagColors[tagName]) { tagColors[tagName] = colorInput.value; saveData(); toggleTagSelection(tagName, colorInput.value); updateTagEditorUI(mode); textInput.value = ''; } }

    function openDetailsModal(taskId) { 
        const task = tasks.find(t => t.id === taskId);
        if (!task || !taskDetailsModal) return;
        currentEditingTaskId = taskId;
        document.getElementById('details-title').textContent = task.title;
        document.getElementById('details-due-date').textContent = task.dueDate;
        document.getElementById('details-importance').textContent = task.importance;
        const descriptionEl = document.getElementById('details-description');
        descriptionEl.textContent = task.description || '無描述';
        const tagsContainer = document.getElementById('details-tags');
        tagsContainer.innerHTML = '';
        if (task.tags && task.tags.length > 0) { task.tags.forEach(tag => { const tagEl = document.createElement('span'); tagEl.className = 'tag-item'; tagEl.textContent = tag.text; tagEl.style.backgroundColor = tag.color; tagsContainer.appendChild(tagEl); }); }
        document.getElementById('details-view').style.display = 'block';
        document.getElementById('edit-view').style.display = 'none';
        taskDetailsModal.classList.add('show');
    }

    // ▼▼▼ 新增功能的核心 ▼▼▼
    function renderCalendar() {
        const monthYearElement = document.getElementById('current-month-year');
        const daysGrid = document.getElementById('days-grid');
        if (!daysGrid || !monthYearElement) { console.error("月曆 DOM 元素找不到！"); return; }

        const year = currentDate.getFullYear();
        const month = currentDate.getMonth();
        monthYearElement.textContent = `${year}年 ${month + 1}月`;
        daysGrid.innerHTML = '';
        
        const dailyTasksList = document.getElementById('daily-tasks-list');
        const dailyTasksTitle = document.getElementById('daily-tasks-title');
        if(dailyTasksList) dailyTasksList.innerHTML = '';
        if(dailyTasksTitle) dailyTasksTitle.textContent = '請選擇一個日期';

        const firstDayOfMonth = new Date(year, month, 1).getDay();
        const lastDateOfMonth = new Date(year, month + 1, 0).getDate();
        const lastDateOfPrevMonth = new Date(year, month, 0).getDate();

        for (let i = firstDayOfMonth; i > 0; i--) { const dayElement = document.createElement('div'); dayElement.classList.add('prev-month-day'); dayElement.textContent = lastDateOfPrevMonth - i + 1; daysGrid.appendChild(dayElement); }

        for (let i = 1; i <= lastDateOfMonth; i++) {
            const dayElement = document.createElement('div');
            dayElement.classList.add('day-cell');
            const dayNumber = document.createElement('span');
            dayNumber.textContent = i;
            dayElement.appendChild(dayNumber);

            const fullDateString = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
            dayElement.dataset.date = fullDateString;

            dayElement.addEventListener('click', () => {
                document.querySelectorAll('.day-cell.selected-day').forEach(el => el.classList.remove('selected-day'));
                dayElement.classList.add('selected-day');
                renderDailyTasks(fullDateString);
            });

            const tasksOnThisDay = tasks.filter(task => task.dueDate === fullDateString);
            if (tasksOnThisDay.length > 0) { const taskIndicator = document.createElement('div'); taskIndicator.style.cssText = 'font-size: 0.7em; color: #d9534f; margin-top: 4px;'; taskIndicator.textContent = `${tasksOnThisDay.length} 個任務`; dayElement.appendChild(taskIndicator); }

            const today = new Date();
            if (i === today.getDate() && month === today.getMonth() && year === today.getFullYear()) { dayElement.classList.add('today'); }
            daysGrid.appendChild(dayElement);
        }
        
        const totalDays = daysGrid.children.length; const remainingDays = (7 - (totalDays % 7)) % 7; for (let i = 1; i <= remainingDays; i++) { const dayElement = document.createElement('div'); dayElement.classList.add('next-month-day'); dayElement.textContent = i; daysGrid.appendChild(dayElement); }
    }

    function renderDailyTasks(dateString) {
        const dailyTasksList = document.getElementById('daily-tasks-list');
        const dailyTasksTitle = document.getElementById('daily-tasks-title');
        if (!dailyTasksList || !dailyTasksTitle) return;

        const date = new Date(dateString);
        dailyTasksTitle.textContent = `${date.getMonth() + 1}月 ${date.getDate()}日 的任務`;
        dailyTasksList.innerHTML = '';

        const tasksForDay = tasks.filter(task => task.dueDate === dateString);

        if (tasksForDay.length === 0) {
            dailyTasksList.innerHTML = '<p style="color: #888; text-align: center;">當天沒有任務</p>';
            return;
        }

        tasksForDay.sort((a, b) => { const urgencyA = calculateUrgencyPercent(a); const urgencyB = calculateUrgencyPercent(b); if (urgencyB !== urgencyA) { return urgencyB - urgencyA; } return b.importance - a.importance; });

        tasksForDay.forEach(task => {
            const itemEl = document.createElement('div');
            itemEl.className = 'daily-task-item';
            const isOverdue = new Date(task.dueDate + "T23:59:59") < new Date();
            let color = '#a0aec0';
            if (isOverdue) { color = '#CF4356'; } 
            else if (task.tags && task.tags.length > 0) { color = task.tags[0].color; }
            itemEl.innerHTML = `<div class="daily-task-color-dot" style="background-color: ${color};"></div><div class="daily-task-info"><div class="title">${task.title}</div><div class="details">重要性: ${task.importance}</div></div>`;
            dailyTasksList.appendChild(itemEl);
        });
    }
    // ▲▲▲ 新增功能的核心 ▲▲▲

    function setupAllEventListeners() {
        const getElement = (id) => document.getElementById(id);
        getElement('add-task-btn').addEventListener('click', () => { temporaryTags = []; updateTagEditorUI('add'); getElement('add-task-modal').classList.add('show'); });
        getElement('close-task-modal').addEventListener('click', () => getElement('add-task-modal').classList.remove('show'));
        getElement('add-custom-tag-btn').addEventListener('click', () => handleAddCustomTag('add'));
        getElement('task-form').addEventListener('submit', (e) => { e.preventDefault(); const newTask = { id: Date.now(), title: getElement('task-title').value, description: getElement('task-description').value, dueDate: getElement('task-due-date').value, importance: parseInt(getElement('task-importance').value), tags: [...temporaryTags] }; tasks.push(newTask); saveData(); renderGraph(); getElement('task-form').reset(); getElement('importance-value').textContent = '50'; getElement('add-task-modal').classList.remove('show'); });
        const importanceSlider = getElement('task-importance'); const importanceValueSpan = getElement('importance-value'); if (importanceSlider && importanceValueSpan) { importanceSlider.addEventListener('input', (e) => { importanceValueSpan.textContent = e.target.value; }); }
        getElement('edit-task-btn').addEventListener('click', () => { const task = tasks.find(t => t.id === currentEditingTaskId); if (!task) return; getElement('edit-task-title').value = task.title; getElement('edit-task-description').value = task.description || ''; getElement('edit-task-due-date').value = task.dueDate; getElement('edit-task-importance').value = task.importance; getElement('edit-importance-value').textContent = task.importance; temporaryTags = task.tags ? [...task.tags] : []; updateTagEditorUI('edit'); getElement('details-view').style.display = 'none'; getElement('edit-view').style.display = 'block'; });
        const editImportanceSlider = getElement('edit-task-importance'); const editImportanceValueSpan = getElement('edit-importance-value'); if (editImportanceSlider && editImportanceValueSpan) { editImportanceSlider.addEventListener('input', (e) => { editImportanceValueSpan.textContent = e.target.value; }); }
        getElement('edit-custom-tag-btn').addEventListener('click', () => handleAddCustomTag('edit'));
        getElement('edit-task-form').addEventListener('submit', (e) => { e.preventDefault(); const taskIndex = tasks.findIndex(t => t.id === currentEditingTaskId); if (taskIndex === -1) return; tasks[taskIndex].title = getElement('edit-task-title').value; tasks[taskIndex].description = getElement('edit-task-description').value; tasks[taskIndex].dueDate = getElement('edit-task-due-date').value; tasks[taskIndex].importance = parseInt(getElement('edit-task-importance').value); tasks[taskIndex].tags = [...temporaryTags]; saveData(); renderGraph(); getElement('task-details-modal').classList.remove('show'); });
        getElement('delete-task-btn').addEventListener('click', () => { if (currentEditingTaskId === null) return; tasks = tasks.filter(t => t.id !== currentEditingTaskId); saveData(); renderGraph(); getElement('task-details-modal').classList.remove('show'); currentEditingTaskId = null; });
        getElement('show-calendar-btn').addEventListener('click', () => { renderCalendar(); if (calendarModal) calendarModal.classList.add('show'); });
        getElement('close-calendar-modal').addEventListener('click', () => { if (calendarModal) calendarModal.classList.remove('show'); });
        getElement('close-details-modal').addEventListener('click', () => { if (taskDetailsModal) taskDetailsModal.classList.remove('show'); });
        window.addEventListener('click', (e) => { if (e.target === taskModal) taskModal.classList.remove('show'); if (e.target === calendarModal) calendarModal.classList.remove('show'); if (e.target === taskDetailsModal) taskDetailsModal.classList.remove('show'); });
    }

    // ------------------- 程式初始化 -------------------
    loadData();
    renderGraph();
    window.addEventListener('resize', renderGraph);
    setupAllEventListeners();
});