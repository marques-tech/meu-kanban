(() => {
  const STORAGE_KEY = 'meu_kanban_tasks_v1';
  const THEME_KEY = 'meu_kanban_theme_v1';
  const COLS = ['todo', 'doing', 'done'];
  const COL_LABELS = { todo: 'To Do', doing: 'Doing', done: 'Done' };

  const defaultTasks = [
    {
      id: 'welcome-1',
      col: 'todo',
      text: 'Adicionar minhas tarefas da semana',
      note: 'Toque em qualquer card para editar detalhes ou prioridade.',
      priority: 'normal',
      createdAt: Date.now()
    },
    {
      id: 'welcome-2',
      col: 'doing',
      text: 'Testar meu novo app no celular',
      note: 'Use o botão "Concluir" quando terminar.',
      priority: 'high',
      createdAt: Date.now() - 1000
    },
    {
      id: 'welcome-3',
      col: 'done',
      text: 'Criar meu app pessoal To Do / Doing / Done',
      note: '',
      priority: 'normal',
      createdAt: Date.now() - 2000
    }
  ];

  let tasks = loadTasks();
  let activeTab = 'todo';
  let editingId = null;
  let lastSnapshot = null;
  let toastTimer = null;
  let draggedId = null;

  // DOM elements
  const boardEl = document.getElementById('board');
  const progressTextEl = document.getElementById('progress-text');
  const quickAddForm = document.getElementById('quick-add-form');
  const quickAddInput = document.getElementById('quick-add-input');
  const desktopColSelect = document.getElementById('desktop-col-select');
  const tabBtns = Array.from(document.querySelectorAll('.tab-btn'));
  const columns = Array.from(document.querySelectorAll('.column'));

  const editBackdrop = document.getElementById('edit-backdrop');
  const editForm = document.getElementById('edit-form');
  const editText = document.getElementById('edit-text');
  const editNote = document.getElementById('edit-note');
  const editCol = document.getElementById('edit-col');
  const editPriority = document.getElementById('edit-priority');
  const editDelete = document.getElementById('edit-delete');
  const editClose = document.getElementById('edit-close');

  const menuBtn = document.getElementById('menu-btn');
  const menuBackdrop = document.getElementById('menu-backdrop');
  const menuClose = document.getElementById('menu-close');
  const menuCopyMd = document.getElementById('menu-copy-md');
  const menuExport = document.getElementById('menu-export');
  const menuImportInput = document.getElementById('menu-import-input');
  const menuClearDone = document.getElementById('menu-clear-done');

  const themeToggle = document.getElementById('theme-toggle');
  const iconSun = document.getElementById('theme-icon-sun');
  const iconMoon = document.getElementById('theme-icon-moon');

  const toastEl = document.getElementById('toast');
  const toastMessageEl = document.getElementById('toast-message');
  const toastUndoBtn = document.getElementById('toast-undo');

  // Persistence
  function loadTasks() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return defaultTasks.slice();
  }

  function saveTasks() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch (_) {}
  }

  function takeSnapshot() {
    lastSnapshot = JSON.parse(JSON.stringify(tasks));
  }

  // Theme
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    if (theme === 'dark') {
      iconSun.classList.remove('hidden');
      iconMoon.classList.add('hidden');
    } else {
      iconSun.classList.add('hidden');
      iconMoon.classList.remove('hidden');
    }
  }

  themeToggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  // Tabs (mobile)
  function setActiveTab(col) {
    activeTab = col;
    tabBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === col));
    columns.forEach((section) => section.classList.toggle('active', section.dataset.col === col));
    desktopColSelect.value = col;
    quickAddInput.placeholder = `Adicionar tarefa em ${COL_LABELS[col]}...`;
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  // Swipe left/right on mobile to switch columns
  let touchStartX = 0;
  let touchStartY = 0;
  boardEl.addEventListener('touchstart', (e) => {
    if (window.innerWidth >= 768) return;
    touchStartX = e.changedTouches[0].clientX;
    touchStartY = e.changedTouches[0].clientY;
  }, { passive: true });

  boardEl.addEventListener('touchend', (e) => {
    if (window.innerWidth >= 768) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      const idx = COLS.indexOf(activeTab);
      if (dx < 0 && idx < COLS.length - 1) setActiveTab(COLS[idx + 1]);
      if (dx > 0 && idx > 0) setActiveTab(COLS[idx - 1]);
    }
  }, { passive: true });

  // Toast
  function showToast(message, canUndo = false) {
    toastMessageEl.textContent = message;
    toastUndoBtn.classList.toggle('hidden', !canUndo);
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
      lastSnapshot = null;
    }, 4500);
  }

  toastUndoBtn.addEventListener('click', () => {
    if (!lastSnapshot) return;
    tasks = lastSnapshot;
    lastSnapshot = null;
    saveTasks();
    render();
    toastEl.classList.add('hidden');
  });

  // Render
  function render() {
    const total = tasks.length;
    const doneCount = tasks.filter((t) => t.col === 'done').length;
    progressTextEl.textContent =
      total === 0 ? 'Nenhuma tarefa ainda' : `${doneCount} de ${total} concluídas`;

    COLS.forEach((col) => {
      const listEl = document.getElementById(`list-${col}`);
      const countEl = document.getElementById(`count-${col}`);
      const tabCountEl = document.getElementById(`tab-count-${col}`);

      const colTasks = tasks
        .filter((t) => t.col === col)
        .sort((a, b) => {
          if (a.priority === 'high' && b.priority !== 'high') return -1;
          if (b.priority === 'high' && a.priority !== 'high') return 1;
          return (b.createdAt || 0) - (a.createdAt || 0);
        });

      countEl.textContent = String(colTasks.length);
      tabCountEl.textContent = String(colTasks.length);
      listEl.innerHTML = '';

      if (colTasks.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'empty-state';
        const hints = {
          todo: ['Tudo em dia por aqui', 'Adicione uma nova tarefa na barra abaixo.'],
          doing: ['Nada em andamento', 'Toque em "Iniciar" em uma tarefa do To Do.'],
          done: ['Nenhuma tarefa concluída ainda', 'As tarefas finalizadas aparecem aqui.']
        };
        empty.innerHTML = `<strong>${hints[col][0]}</strong><span>${hints[col][1]}</span>`;
        listEl.appendChild(empty);
        return;
      }

      colTasks.forEach((task) => {
        const li = document.createElement('li');
        li.className = 'task-card';
        li.draggable = true;
        li.dataset.id = task.id;

        const main = document.createElement('div');
        main.className = 'task-main';

        const titleRow = document.createElement('div');
        titleRow.className = 'task-title-row';

        const title = document.createElement('p');
        title.className = 'task-text';
        title.textContent = task.text;
        titleRow.appendChild(title);

        if (task.priority === 'high' && col !== 'done') {
          const tag = document.createElement('span');
          tag.className = 'priority-tag';
          tag.textContent = 'Alta';
          titleRow.appendChild(tag);
        }

        main.appendChild(titleRow);

        if (task.note && task.note.trim()) {
          const note = document.createElement('p');
          note.className = 'task-note';
          note.textContent = task.note.trim();
          main.appendChild(note);
        }

        const actions = document.createElement('div');
        actions.className = 'task-actions';

        const moveBtn = document.createElement('button');
        moveBtn.type = 'button';
        if (col === 'todo') {
          moveBtn.className = 'quick-move-btn';
          moveBtn.textContent = 'Iniciar →';
          moveBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            moveTask(task.id, 'doing', 'Movida para Doing');
          });
        } else if (col === 'doing') {
          moveBtn.className = 'quick-move-btn btn-finish';
          moveBtn.textContent = '✓ Concluir';
          moveBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            moveTask(task.id, 'done', 'Tarefa concluída!');
          });
        } else {
          moveBtn.className = 'quick-move-btn';
          moveBtn.textContent = '↩ Reabrir';
          moveBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            moveTask(task.id, 'todo', 'Reaberta em To Do');
          });
        }

        actions.appendChild(moveBtn);
        li.appendChild(main);
        li.appendChild(actions);

        li.addEventListener('click', () => openEditSheet(task.id));

        // Drag & drop (desktop)
        li.addEventListener('dragstart', () => {
          draggedId = task.id;
          li.classList.add('dragging');
        });
        li.addEventListener('dragend', () => {
          draggedId = null;
          li.classList.remove('dragging');
          document.querySelectorAll('.task-list').forEach((l) => l.classList.remove('drag-over'));
        });

        listEl.appendChild(li);
      });
    });
  }

  // Drag & drop dropzones
  document.querySelectorAll('.task-list').forEach((listEl) => {
    listEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      listEl.classList.add('drag-over');
    });
    listEl.addEventListener('dragleave', () => {
      listEl.classList.remove('drag-over');
    });
    listEl.addEventListener('drop', (e) => {
      e.preventDefault();
      listEl.classList.remove('drag-over');
      if (!draggedId) return;
      const targetCol = listEl.dataset.col;
      moveTask(draggedId, targetCol, `Movida para ${COL_LABELS[targetCol]}`);
    });
  });

  function moveTask(id, targetCol, message) {
    const task = tasks.find((t) => t.id === id);
    if (!task || task.col === targetCol) return;
    takeSnapshot();
    task.col = targetCol;
    saveTasks();
    render();
    showToast(message, true);
  }

  // Quick Add
  quickAddForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = quickAddInput.value.trim();
    if (!text) return;
    const targetCol = window.innerWidth >= 768 ? desktopColSelect.value : activeTab;
    tasks.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      col: targetCol,
      text,
      note: '',
      priority: 'normal',
      createdAt: Date.now()
    });
    quickAddInput.value = '';
    saveTasks();
    render();
  });

  // Edit Sheet
  function openEditSheet(id) {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    editingId = id;
    editText.value = task.text;
    editNote.value = task.note || '';
    editCol.value = task.col;
    editPriority.value = task.priority || 'normal';
    editBackdrop.classList.remove('hidden');
    editBackdrop.setAttribute('aria-hidden', 'false');
    setTimeout(() => editText.focus(), 60);
  }

  function closeEditSheet() {
    editingId = null;
    editBackdrop.classList.add('hidden');
    editBackdrop.setAttribute('aria-hidden', 'true');
  }

  editClose.addEventListener('click', closeEditSheet);
  editBackdrop.addEventListener('click', (e) => {
    if (e.target === editBackdrop) closeEditSheet();
  });

  editForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!editingId) return;
    const task = tasks.find((t) => t.id === editingId);
    const newText = editText.value.trim();
    if (!task || !newText) return;
    task.text = newText;
    task.note = editNote.value.trim();
    task.col = editCol.value;
    task.priority = editPriority.value;
    saveTasks();
    render();
    closeEditSheet();
    showToast('Tarefa atualizada');
  });

  editDelete.addEventListener('click', () => {
    if (!editingId) return;
    takeSnapshot();
    tasks = tasks.filter((t) => t.id !== editingId);
    saveTasks();
    render();
    closeEditSheet();
    showToast('Tarefa excluída', true);
  });

  // Menu Sheet
  function openMenuSheet() {
    menuBackdrop.classList.remove('hidden');
    menuBackdrop.setAttribute('aria-hidden', 'false');
  }

  function closeMenuSheet() {
    menuBackdrop.classList.add('hidden');
    menuBackdrop.setAttribute('aria-hidden', 'true');
  }

  menuBtn.addEventListener('click', openMenuSheet);
  menuClose.addEventListener('click', closeMenuSheet);
  menuBackdrop.addEventListener('click', (e) => {
    if (e.target === menuBackdrop) closeMenuSheet();
  });

  menuCopyMd.addEventListener('click', async () => {
    const grouped = {
      todo: tasks.filter((t) => t.col === 'todo').map((t) => t.text),
      doing: tasks.filter((t) => t.col === 'doing').map((t) => t.text),
      done: tasks.filter((t) => t.col === 'done').map((t) => t.text)
    };
    const rows = Math.max(grouped.todo.length, grouped.doing.length, grouped.done.length, 1);
    const esc = (s) => (s || '').replace(/\|/g, '\\|');
    const lines = ['| To Do | Doing | Done |', '| --- | --- | --- |'];
    for (let i = 0; i < rows; i++) {
      lines.push(`| ${esc(grouped.todo[i])} | ${esc(grouped.doing[i])} | ${esc(grouped.done[i])} |`);
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      closeMenuSheet();
      showToast('Tabela Markdown copiada!');
    } catch (_) {
      showToast('Não foi possível copiar');
    }
  });

  menuExport.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meu-kanban-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    closeMenuSheet();
    showToast('Backup exportado!');
  });

  menuImportInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed)) throw new Error('Formato inválido');
        takeSnapshot();
        tasks = parsed.filter((t) => t && typeof t.text === 'string' && COLS.includes(t.col));
        saveTasks();
        render();
        closeMenuSheet();
        showToast('Backup restaurado!', true);
      } catch (_) {
        showToast('Arquivo de backup inválido');
      }
      menuImportInput.value = '';
    };
    reader.readAsText(file);
  });

  menuClearDone.addEventListener('click', () => {
    const hasDone = tasks.some((t) => t.col === 'done');
    if (!hasDone) {
      closeMenuSheet();
      showToast('Não há tarefas concluídas');
      return;
    }
    takeSnapshot();
    tasks = tasks.filter((t) => t.col !== 'done');
    saveTasks();
    render();
    closeMenuSheet();
    showToast('Concluídas removidas', true);
  });

  // Escape closes sheets
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeEditSheet();
      closeMenuSheet();
    }
  });

  // Register Service Worker for offline PWA
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  initTheme();
  setActiveTab('todo');
  render();
})();
