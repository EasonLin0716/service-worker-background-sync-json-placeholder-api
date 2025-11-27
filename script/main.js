// app.js

const API_URL = 'https://jsonplaceholder.typicode.com/posts';

// 註冊 Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js')
    .then(reg => {
      console.log('✅ Service Worker 註冊成功');
      
      // 檢查是否支援 Background Sync
      if ('sync' in reg) {
        console.log('✅ 支援 Background Sync');
      } else {
        console.log('❌ 不支援 Background Sync');
        showMessage('此瀏覽器不支援背景同步功能', 'error');
      }
    })
    .catch(err => console.error('❌ Service Worker 註冊失敗:', err));

  // 監聽來自 Service Worker 的訊息
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data.type === 'SYNC_COMPLETE') {
      showMessage(`✅ 成功同步了 ${event.data.count} 篇文章！`, 'success');
      displayPendingPosts();
      displaySyncedPosts();
    }
  });
}

// 開啟 IndexedDB
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('PostsDB', 1);
    
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    
    request.onupgradeneeded = event => {
      const db = event.target.result;
      
      // 建立待同步的文章儲存區
      if (!db.objectStoreNames.contains('pending')) {
        db.createObjectStore('pending', { keyPath: 'id', autoIncrement: true });
      }
      
      // 建立已同步的文章儲存區
      if (!db.objectStoreNames.contains('synced')) {
        db.createObjectStore('synced', { keyPath: 'id', autoIncrement: true });
      }
    };
  });
}

// 儲存文章到 IndexedDB (pending)
async function savePendingPost(post) {
  const db = await openDB();
  const tx = db.transaction('pending', 'readwrite');
  const store = tx.objectStore('pending');
  
  return new Promise((resolve, reject) => {
    const request = store.add(post);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// 儲存已同步的文章
async function saveSyncedPost(post) {
  const db = await openDB();
  const tx = db.transaction('synced', 'readwrite');
  const store = tx.objectStore('synced');
  
  return new Promise((resolve, reject) => {
    const request = store.add(post);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// 取得待同步的文章
async function getPendingPosts() {
  const db = await openDB();
  const tx = db.transaction('pending', 'readonly');
  const store = tx.objectStore('pending');
  
  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// 取得已同步的文章
async function getSyncedPosts() {
  const db = await openDB();
  const tx = db.transaction('synced', 'readonly');
  const store = tx.objectStore('synced');
  
  return new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// 顯示待同步的文章
async function displayPendingPosts() {
  const posts = await getPendingPosts();
  const list = document.getElementById('pending-list');
  const count = document.getElementById('pending-count');
  
  count.textContent = posts.length;
  
  if (posts.length === 0) {
    list.innerHTML = '<p style="color: #999;">目前沒有待同步的文章</p>';
    return;
  }
  
  list.innerHTML = posts.map(post => `
    <div class="pending-item">
      <span class="badge badge-pending">待同步</span>
      <h4>${post.title}</h4>
      <p>${post.body}</p>
      <small>建立時間：${new Date(post.timestamp).toLocaleString()}</small>
    </div>
  `).join('');
}

// 顯示已同步的文章
async function displaySyncedPosts() {
  const posts = await getSyncedPosts();
  const list = document.getElementById('synced-list');
  const count = document.getElementById('synced-count');
  
  count.textContent = posts.length;
  
  if (posts.length === 0) {
    list.innerHTML = '<p style="color: #999;">目前沒有已同步的文章</p>';
    return;
  }
  
  list.innerHTML = posts.map(post => `
    <div class="synced-item">
      <span class="badge badge-synced">已同步</span>
      <h4>${post.title}</h4>
      <p>${post.body}</p>
      <small>同步時間：${new Date(post.syncedAt).toLocaleString()}</small>
      ${post.serverId ? `<br><small>伺服器 ID: ${post.serverId}</small>` : ''}
    </div>
  `).join('');
}

// 顯示訊息
function showMessage(text, type) {
  const messageEl = document.getElementById('message-status');
  messageEl.textContent = text;
  messageEl.className = `status ${type}`;
  messageEl.style.display = 'block';
  
  setTimeout(() => {
    messageEl.style.display = 'none';
  }, 5000);
}

// 表單提交
document.getElementById('post-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const title = document.getElementById('title').value;
  const body = document.getElementById('body').value;
  
  const post = {
    title,
    body,
    userId: 1, // JSONPlaceholder 需要這個欄位
    timestamp: Date.now()
  };
  
  try {
    // 先嘗試直接發送
    if (navigator.onLine) {
      try {
        const response = await fetch(API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(post)
        });
        
        if (response.ok) {
          const result = await response.json();
          console.log('✅ 文章已發布:', result);
          
          // 儲存到已同步列表
          await saveSyncedPost({
            ...post,
            serverId: result.id,
            syncedAt: Date.now()
          });
          
          showMessage('✅ 文章已成功發布！', 'success');
          e.target.reset();
          displaySyncedPosts();
          return;
        }
      } catch (error) {
        console.log('線上發送失敗，改為離線儲存:', error);
      }
    }
    
    // 如果失敗或離線，儲存到 IndexedDB
    await savePendingPost(post);
    showMessage('📝 文章已儲存，將在有網路時自動發布', 'offline');
    
    // 註冊背景同步
    if ('serviceWorker' in navigator && 'sync' in (await navigator.serviceWorker.ready)) {
      const registration = await navigator.serviceWorker.ready;
      await registration.sync.register('sync-posts');
      console.log('🔄 背景同步已註冊');
    }
    
    // 更新顯示
    displayPendingPosts();
    e.target.reset();
    
  } catch (error) {
    console.error('❌ 錯誤:', error);
    showMessage('❌ 錯誤：' + error.message, 'error');
  }
});

// 監聽網路狀態變化
window.addEventListener('online', () => {
  const status = document.getElementById('network-status');
  status.textContent = '🌐 網路狀態：線上';
  status.className = 'status online';
  showMessage('網路已恢復，正在同步...', 'success');
});

window.addEventListener('offline', () => {
  const status = document.getElementById('network-status');
  status.textContent = '📴 網路狀態：離線';
  status.className = 'status offline';
  showMessage('目前離線，文章將在恢復網路後自動發布', 'offline');
});

// 初始化
displayPendingPosts();
displaySyncedPosts();

// 更新網路狀態
if (navigator.onLine) {
  document.getElementById('network-status').textContent = '🌐 網路狀態：線上';
  document.getElementById('network-status').className = 'status online';
} else {
  document.getElementById('network-status').textContent = '📴 網路狀態：離線';
  document.getElementById('network-status').className = 'status offline';
}