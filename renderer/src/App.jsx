import { useState, useEffect, useRef } from 'react';
import ControlsPane from './components/ControlsPane';
import './App.css';

function LogModal({ log, onClose }) {
  return (
    <div className="log-modal-overlay" onClick={onClose}>
      <div className="log-modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="log-modal-header">
          <h3>Chi tiết Nhật ký xử lý</h3>
          <button className="close-btn" onClick={onClose}>Đóng</button>
        </div>
        <pre className="log-modal-body">{log}</pre>
      </div>
    </div>
  );
}

function App() {
  const [log, setLog] = useState('');
  const [isRendering, setIsRendering] = useState(false);
  const [encoder, setEncoder] = useState('copy');
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [isCookieRequired, setIsCookieRequired] = useState(false);
  const [statusText, setStatusText] = useState('Sẵn sàng');
  const [progress, setProgress] = useState(0);
  const [splitMode, setSplitMode] = useState('duration');
  
  const [videoQueue, setVideoQueue] = useState([]); // Array of {id: string, type: 'url'|'file', value: string}
  const [currentQueueIndex, setCurrentQueueIndex] = useState(0);
  
  const [updateInfo, setUpdateInfo] = useState(null); 
  const [isDownloadingUpdate, setIsDownloadingUpdate] = useState(false);
  const [isUpdateDownloaded, setIsUpdateDownloaded] = useState(false);
  const [updateStatus, setUpdateStatus] = useState(''); 

  const urlInputRef = useRef(null);
  const durationInputRef = useRef(null);
  const partsInputRef = useRef(null);
  const savePathInputRef = useRef(null);
  const logOutputRef = useRef(null);
  const fullLogRef = useRef('');

  const jobStateRef = useRef();
  const linkProcessedRef = useRef(false);

  useEffect(() => {
    jobStateRef.current = { isRendering, videoQueue, currentQueueIndex, splitMode };
  }, [isRendering, videoQueue, currentQueueIndex, splitMode]);

  useEffect(() => {
    const removeLogListener = window.electronAPI.onProcessLog((logLine) => {
        const { isRendering, videoQueue, currentQueueIndex } = jobStateRef.current || {};
        
        fullLogRef.current += logLine + '\n';

        if (logLine.startsWith('STATUS:')) { 
          setStatusText(logLine.replace('STATUS:', '').trim()); 
        }
        
        if (logLine.includes('LINK_SUCCESS')) {
            linkProcessedRef.current = true;
            if (isRendering && videoQueue.length > 0) {
                const nextIndex = currentQueueIndex + 1;
                if (nextIndex < videoQueue.length) {
                    setUpdateStatus(`Video ${currentQueueIndex + 1} thành công. Chuyển sang video ${nextIndex + 1}...`);
                    runJob(nextIndex, videoQueue); 
                } else {
                    setIsRendering(false);
                    setUpdateStatus(`Hoàn tất! Đã xử lý ${videoQueue.length} video.`);
                    setStatusText('Sẵn sàng');
                    setVideoQueue([]);
                    setCurrentQueueIndex(0);
                    setProgress(100);
                }
            }
        } else if (logLine.includes('LINK_ERROR:')) {
            linkProcessedRef.current = true;
            const errorMsg = logLine.replace('LINK_ERROR:', '').trim();
            setUpdateStatus(`Video ${currentQueueIndex + 1} bị lỗi: ${errorMsg}. Đang bỏ qua và chuyển sang video tiếp theo...`);
            if (isRendering && videoQueue.length > 0) {
                const nextIndex = currentQueueIndex + 1;
                if (nextIndex < videoQueue.length) {
                    runJob(nextIndex, videoQueue); 
                } else {
                    setIsRendering(false);
                    setUpdateStatus(`Hoàn tất! Đã xử lý ${videoQueue.length} video (có video bị lỗi đã được bỏ qua).`);
                    setStatusText('Sẵn sàng');
                    setVideoQueue([]);
                    setCurrentQueueIndex(0);
                    setProgress(100);
                }
            }
        }
        
        if (logLine.includes('FATAL_ERROR:')) {
            setIsRendering(false); 
            setUpdateStatus(`LỖI NGHIÊM TRỌNG! Đã dừng hàng đợi.`);
            setStatusText('Đã xảy ra lỗi nghiêm trọng!');
            setVideoQueue([]);
            setCurrentQueueIndex(0);
        }
        
        if (logLine.includes('--- Tiến trình kết thúc')) {
            if (!linkProcessedRef.current && isRendering && videoQueue.length > 0) {
                const exitCodeMatch = logLine.match(/mã (\d+)/);
                const exitCode = exitCodeMatch ? parseInt(exitCodeMatch[1]) : 0;
                
                if (exitCode === 0 || exitCode === 1) {
                    const nextIndex = currentQueueIndex + 1;
                    if (nextIndex < videoQueue.length) {
                        if (exitCode === 1) {
                            setUpdateStatus(`Video ${currentQueueIndex + 1} bị lỗi. Đang bỏ qua và chuyển sang video tiếp theo...`);
                        }
                        linkProcessedRef.current = false;
                        runJob(nextIndex, videoQueue); 
                    } else {
                        setIsRendering(false);
                        setUpdateStatus(`Hoàn tất! Đã xử lý ${videoQueue.length} video.`);
                        setStatusText('Sẵn sàng');
                        setVideoQueue([]);
                        setCurrentQueueIndex(0);
                        setProgress(100);
                        linkProcessedRef.current = false;
                    }
                }
            } else if (!isRendering || videoQueue.length === 0) {
                setIsRendering(false);
                setStatusText('Hoàn tất!');
                setProgress(100);
                linkProcessedRef.current = false;
            }
        }
        
        setLog(prev => {
            const newLog = prev + logLine + '\n';
            const lines = newLog.split('\n');
            return lines.slice(-100).join('\n');
        });
      });
  
    const removeProgressListener = window.electronAPI.onProcessProgress(({ type, value }) => {
      setProgress(value);
      if (type === 'DONE') {
        setProgress(100);
      }
    });
    
    const removeCookieListener = window.electronAPI.onCookieRequired(() => {
        const errorMsg = 'ERROR: Video này yêu cầu cookies để tải.\n';
        setLog(prev => prev + errorMsg);
        fullLogRef.current += errorMsg;
        setIsCookieRequired(true);
        setStatusText('Cảnh báo: Video yêu cầu cookies.');
        setUpdateStatus('Video này yêu cầu cookies. Đang bỏ qua và tiếp tục...');
        const { isRendering, videoQueue, currentQueueIndex } = jobStateRef.current || {};
        if (isRendering && videoQueue && videoQueue.length > 0) {
            const nextIndex = currentQueueIndex + 1;
            if (nextIndex < videoQueue.length) {
                setTimeout(() => {
                    runJob(nextIndex, videoQueue);
                }, 1000);
            } else {
                setIsRendering(false);
                setUpdateStatus(`Hoàn tất! Đã xử lý ${videoQueue.length} video (có video yêu cầu cookies đã được bỏ qua).`);
                setStatusText('Sẵn sàng');
                setVideoQueue([]);
                setCurrentQueueIndex(0);
            }
        }
    });
    
    const removeUpdateMessageListener = window.electronAPI.onUpdateMessage((message) => {
        setUpdateStatus(message);
    });
    const removeUpdateAvailableListener = window.electronAPI.onUpdateAvailable((info) => {
        setUpdateInfo(info); 
        setIsUpdateDownloaded(false);
        setIsDownloadingUpdate(false);
    });
    const removeUpdateProgressListener = window.electronAPI.onUpdateProgress((percent) => {
        setIsDownloadingUpdate(true);
        setProgress(percent); 
    });
    const removeUpdateDownloadedListener = window.electronAPI.onUpdateDownloaded(() => {
        setIsUpdateDownloaded(true); 
        setIsDownloadingUpdate(false);
        setProgress(100);
    });
    
    return () => {
      removeLogListener();
      removeProgressListener();
      removeCookieListener();
      removeUpdateMessageListener();
      removeUpdateAvailableListener();
      removeUpdateProgressListener();
      removeUpdateDownloadedListener();
    };
  }, []);

  useEffect(() => {
    if (logOutputRef.current) {
      logOutputRef.current.scrollTop = logOutputRef.current.scrollHeight;
    }
  }, [log]);

  const runJob = (index, queue = videoQueue) => {
    const videoItem = queue[index]; 
    if (!videoItem) {
        setIsRendering(false);
        setUpdateStatus('Lỗi hàng đợi!');
        setVideoQueue([]);
        return;
    }
    linkProcessedRef.current = false;
    setCurrentQueueIndex(index);
    setUpdateStatus(`Đang xử lý video ${index + 1}/${queue.length}:`); 
    setStatusText(`Bắt đầu...`); 
    
    const displayName = videoItem.type === 'file' ? `File: ${videoItem.value}` : videoItem.value;
    const startLog = `--- Bắt đầu Video ${index + 1}/${queue.length}: ${displayName} ---\n`;
    setLog(startLog);
    fullLogRef.current = startLog;
    
    setProgress(0);
    setIsCookieRequired(false);
    const { splitMode: currentSplitMode } = jobStateRef.current;
    const durationValue = (currentSplitMode === 'duration') 
                            ? (durationInputRef.current ? durationInputRef.current.value : 120) 
                            : 0; 
    window.electronAPI.runProcessWithLayout({
      url: videoItem.type === 'url' ? videoItem.value : null,
      filePath: videoItem.type === 'file' ? videoItem.value : null,
      parts: partsInputRef.current.value,
      partDuration: durationValue, 
      savePath: savePathInputRef.current.value,
      encoder: encoder,
    });
  };

  const handleSelectVideoFile = async () => {
    const filePath = await window.electronAPI.openVideoDialog();
    if (filePath) {
      // Add to queue with unique ID
      const newItem = { 
        id: `file-${Date.now()}-${Math.random()}`, 
        type: 'file', 
        value: filePath 
      };
      setVideoQueue(prev => [...prev, newItem]);
      setUpdateStatus(`Đã thêm file vào hàng đợi`);
    }
  };

  const handleAddUrl = () => {
    const urlsText = urlInputRef.current.value;
    if (!urlsText.trim()) {
      alert('Vui lòng nhập ít nhất một link YouTube.');
      return;
    }
    const urls = urlsText.split('\n')
                         .map(url => url.trim())
                         .filter(url => url.startsWith('http'));
    if (urls.length === 0) {
      alert('Không tìm thấy link YouTube hợp lệ. (Phải bắt đầu bằng http và mỗi link 1 dòng).');
      return;
    }
    const newItems = urls.map(url => ({
      id: `url-${Date.now()}-${Math.random()}`,
      type: 'url',
      value: url
    }));
    setVideoQueue(prev => [...prev, ...newItems]);
    urlInputRef.current.value = ''; // Clear input
    setUpdateStatus(`Đã thêm ${urls.length} link vào hàng đợi`);
  };

  const handleRemoveFromQueue = (itemId) => {
    if (isRendering) {
      alert('Không thể xóa video khi đang render. Vui lòng hủy render trước.');
      return;
    }
    setVideoQueue(prev => prev.filter(item => item.id !== itemId));
    setUpdateStatus('Đã xóa video khỏi hàng đợi');
  };

  const handleClearQueue = () => {
    if (isRendering) {
      alert('Không thể xóa hàng đợi khi đang render. Vui lòng hủy render trước.');
      return;
    }
    if (window.confirm('Bạn có chắc muốn xóa tất cả video khỏi hàng đợi?')) {
      setVideoQueue([]);
      urlInputRef.current.value = '';
      setUpdateStatus('Đã xóa tất cả video khỏi hàng đợi');
    }
  };

  const handleRunRender = () => {
    if (videoQueue.length === 0) {
      return alert('Hàng đợi trống! Vui lòng thêm video từ máy tính hoặc link YouTube.');
    }
    
    if (isRendering) return;
    
    const startLog = `Bắt đầu xử lý hàng đợi ${videoQueue.length} video...\n`;
    setLog(startLog);
    fullLogRef.current = startLog;
    
    setIsRendering(true);
    setUpdateStatus(`Đã bắt đầu render ${videoQueue.length} video.`); 
    setCurrentQueueIndex(0); 
    runJob(0, videoQueue);
  };

  const handleBrowse = async () => {
    const path = await window.electronAPI.openDirectoryDialog();
    if (path) savePathInputRef.current.value = path;
  };
  
  const handleReset = () => {
    if (isRendering) { 
        if (window.confirm("Bạn có chắc muốn hủy hàng đợi xử lý? (Video hiện tại sẽ hoàn tất và dừng lại)")) {
            setVideoQueue([]); 
            setUpdateStatus('Đang hủy... Chờ video hiện tại hoàn tất.');
        }
        return; 
    }
    setLog(''); 
    fullLogRef.current = '';
    setStatusText('Sẵn sàng');
    setProgress(0);
    if(urlInputRef.current) urlInputRef.current.value = '';
    if(savePathInputRef.current) savePathInputRef.current.value = '';
    setIsRendering(false); 
    setVideoQueue([]); 
    setCurrentQueueIndex(0);
    setUpdateStatus('');
    setUpdateInfo(null); 
    setIsDownloadingUpdate(false); 
    setIsUpdateDownloaded(false);
  };
  
  const handleUpdateCookiesAndRetry = async () => {
    setIsCookieRequired(false);
    const result = await window.electronAPI.updateCookies();
    if (result.success) {
      handleRunRender();
    } else {
        alert(result.message);
    }
  };

  const handleDownloadUpdate = () => {
    setIsDownloadingUpdate(true);
    setUpdateStatus('Bắt đầu tải bản cập nhật...');
    window.electronAPI.startDownload();
  };
  
  const handleInstallUpdate = () => {
    window.electronAPI.quitAndInstall();
  };
  
  const controlRefs = { urlInputRef, durationInputRef, partsInputRef, savePathInputRef, logOutputRef };

  return (
    <div className="app-container">
      {isLogModalOpen && <LogModal log={fullLogRef.current} onClose={() => setIsLogModalOpen(false)} />}
      {isCookieRequired && (
        <div className="cookie-modal-overlay">
          <div className="cookie-modal-content">
            <h3>Video Yêu Cầu Cookies</h3>
            <p>Video này có thể là video riêng tư hoặc bị giới hạn, yêu cầu cookies để tải xuống. Vui lòng cập nhật file cookies.txt trong thư mục cài đặt và thử lại.</p>
            <button onClick={() => setIsCookieRequired(false)}>Đóng</button>
          </div>
        </div>
      )}

      <ControlsPane 
        refs={controlRefs}
        log={log}
        isRendering={isRendering}
        statusText={statusText}
        progress={progress}
        onRunRender={handleRunRender}
        onBrowse={handleBrowse}
        onReset={handleReset}
        encoder={encoder}
        onEncoderChange={(e) => setEncoder(e.target.value)}
        onOpenLogModal={() => setIsLogModalOpen(true)}
        splitMode={splitMode}
        onSplitModeChange={(e) => setSplitMode(e.target.value)}
        onSelectVideoFile={handleSelectVideoFile}
        onAddUrl={handleAddUrl}
        onRemoveFromQueue={handleRemoveFromQueue}
        onClearQueue={handleClearQueue}
        videoQueue={videoQueue}
        currentQueueIndex={currentQueueIndex}
        isRendering={isRendering}
        updateStatus={updateStatus}
        isUpdateAvailable={updateInfo !== null}
        isDownloadingUpdate={isDownloadingUpdate}
        isUpdateDownloaded={isUpdateDownloaded}
        onDownloadUpdate={handleDownloadUpdate}
        onInstallUpdate={handleInstallUpdate}
      />
    </div>
  );
}

export default App;
