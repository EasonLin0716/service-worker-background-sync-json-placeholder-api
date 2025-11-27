// sw.js

const CACHE_NAME = 'posts-cache-v1';
const API_URL = 'https://jsonplaceholder.typicode.com/posts';

// 開啟 IndexedDB
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('PostsDB', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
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

// 刪除待同步的文章
async function deletePendingPost(id) {
  const db = await openDB();
  const tx = db.transaction('pending', 'readwrite');
  const store = tx.objectStore('pending');
  
  return new Promise((resolve, reject) => {
    const request = store.delete(id);
    request.onsuccess = () => resolve();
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

// 處理背景同步
self.addEventListener('sync', event => {
  console.log('🔄 背景同步觸發:', event.tag);
  
  if (event.tag === 'sync-posts') {
    event.waitUntil(syncPosts());
  }
});

async function syncPosts() {
  console.log('開始同步文章到 JSONPlaceholder...');
  
  try {
    const posts = await getPendingPosts();
    console.log(`找到 ${posts.length} 篇待同步文章`);
    
    if (posts.length === 0) {
      console.log('沒有需要同步的文章');
      return;
    }
    
    let successCount = 0;
    
    // 逐一傳送到 JSONPlaceholder
    for (const post of posts) {
      try {
        console.log('正在同步文章:', post.title);
        
        const response = await fetch(API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json; charset=UTF-8'
          },
          body: JSON.stringify({
            title: post.title,
            body: post.body,
            userId: post.userId || 1
          })
        });
        
        if (response.ok) {
          const result = await response.json();
          console.log('✅ 文章已同步:', result);
          
          // 儲存到已同步列表
          await saveSyncedPost({
            title: post.title,
            body: post.body,
            userId: post.userId,
            serverId: result.id,
            syncedAt: Date.now(),
            originalTimestamp: post.timestamp
          });
          
          // 從待同步列表中刪除
          await deletePendingPost(post.id);
          successCount++;
          
        } else {
          console.error('❌ 同步失敗:', response.status, response.statusText);
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
      } catch (error) {
        console.error('同步單篇文章時出錯:', error);
        throw error; // 重新拋出錯誤，讓整個同步失敗並重試
      }
    }
    
    console.log(`✅ 成功同步 ${successCount} 篇文章`);
    
    // 通知所有客戶端同步完成
    const clients = await self.clients.matchAll();
    clients.forEach(client => {
      client.postMessage({
        type: 'SYNC_COMPLETE',
        count: successCount
      });
    });
    
  } catch (error) {
    console.error('❌ 同步失敗，稍後重試:', error);
    throw error; // 讓瀏覽器自動重試
  }
}

// 安裝事件
self.addEventListener('install', event => {
  console.log('[Service Worker] 安裝中...');
  self.skipWaiting();
});

// 啟動事件
self.addEventListener('activate', event => {
  console.log('[Service Worker] 啟動中...');
  event.waitUntil(self.clients.claim());
});

// 攔截請求（快取策略）
self.addEventListener('fetch', event => {
  // 只快取 GET 請求
  if (event.request.method !== 'GET') {
    return;
  }
  
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        return response || fetch(event.request);
      })
  );
});