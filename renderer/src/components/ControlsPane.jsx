import React from 'react';

function ControlsPane(props) {
  const { 
    refs,
    log, isRendering,
    statusText, progress,
    encoder, onEncoderChange,
    onRunRender, onBrowse, onReset,
    onOpenLogModal,
    splitMode, onSplitModeChange,
    onSelectVideoFile,
    onAddUrl,
    onRemoveFromQueue,
    onClearQueue,
    videoQueue,
    currentQueueIndex,
    // <<< NHẬN PROPS MỚI CHO UPDATE >>>
    updateStatus,
    isUpdateAvailable,
    isDownloadingUpdate,
    isUpdateDownloaded,
    onDownloadUpdate,
    onInstallUpdate
  } = props;
  
  return (
    <div className="controls-pane">
      <div className="controls-pane-header">
        <h2>Bảng điều khiển</h2>
      </div>
      <div className="controls-pane-content">
      <div className="control-group">
        <label>Thêm video vào hàng đợi:</label>
        <div className="button-group" style={{ marginBottom: '12px' }}>
          <button onClick={onSelectVideoFile} disabled={isRendering || isDownloadingUpdate}>
            📁 Chọn file video
          </button>
        </div>
        <label htmlFor="youtube-url">HOẶC nhập link YouTube (Mỗi link 1 dòng):</label>
        <textarea 
          id="youtube-url" 
          ref={refs.urlInputRef} 
          placeholder="Dán MỘT hoặc NHIỀU link YouTube, mỗi link một dòng..." 
          rows="3"
          disabled={isRendering || isDownloadingUpdate}
          style={{ marginBottom: '10px' }}
        />
        <button 
          onClick={onAddUrl} 
          disabled={isRendering || isDownloadingUpdate}
          style={{ width: '100%', marginBottom: '10px' }}
        >
          ➕ Thêm link vào hàng đợi
        </button>
      </div>

      <div className="control-group">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <label style={{ margin: 0 }}>Hàng đợi video ({videoQueue?.length || 0}):</label>
          {videoQueue && videoQueue.length > 0 && (
            <button 
              onClick={onClearQueue} 
              disabled={isRendering || isDownloadingUpdate}
              style={{ 
                padding: '6px 12px', 
                fontSize: '0.85rem',
                background: 'var(--danger)'
              }}
            >
              Xóa tất cả
            </button>
          )}
        </div>
        <div style={{ 
          maxHeight: '250px', 
          overflowY: 'auto', 
          border: '1px solid var(--border-color)', 
          borderRadius: '12px',
          padding: '12px',
          background: 'var(--tertiary-bg)'
        }}>
          {videoQueue && videoQueue.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {videoQueue.map((item, idx) => (
                <div 
                  key={item.id}
                  className={`queue-item ${idx === currentQueueIndex && isRendering ? 'active' : ''}`}
                >
                  <span className="queue-item-content">
                    {idx + 1}. {item.type === 'file' ? `📁 ${item.value.split('\\').pop()}` : `🔗 ${item.value}`}
                  </span>
                  <div className="queue-item-actions">
                    <button
                      onClick={() => onRemoveFromQueue(item.id)}
                      disabled={isRendering || isDownloadingUpdate}
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ color: 'var(--secondary-text)', textAlign: 'center', padding: '20px' }}>
              Hàng đợi trống. Thêm video hoặc link để bắt đầu.
            </div>
          )}
        </div>
      </div>
      
      <div className="control-group">
        <label htmlFor="split-mode">Phương thức chia video:</label>
        <select id="split-mode" value={splitMode} onChange={onSplitModeChange} disabled={isRendering || isDownloadingUpdate}>
          <option value="duration">Theo Thời lượng (giây)</option>
          <option value="equal">Chia đều (theo Số phần)</option>
        </select>
      </div>

      {splitMode === 'duration' && (
        <div className="control-group">
          <label htmlFor="part-duration">Thời lượng mỗi phần (giây):</label>
          <input type="number" id="part-duration" ref={refs.durationInputRef} defaultValue="120" min="1" disabled={isRendering || isDownloadingUpdate} />
        </div>
      )}

      <div className="control-group">
        <label htmlFor="parts-input">
          {splitMode === 'duration' ? 'Số phần TỐI ĐA:' : 'Chia thành (Số phần):'}
        </label>
        <input type="number" id="parts-input" ref={refs.partsInputRef} defaultValue="10" min="1" disabled={isRendering || isDownloadingUpdate} />
      </div>

      <div className="control-group">
        <label htmlFor="encoder-select">Encoder (Bộ mã hóa):</label>
        <select id="encoder-select" value={encoder} onChange={onEncoderChange} disabled={isRendering || isDownloadingUpdate}>
          <option value="copy">Copy (Nhanh nhất - Không re-encode)</option>
          <option value="libx264">Phần mềm (x264 - Tương thích nhất)</option>
          <option value="hevc_nvenc">Phần cứng (NVIDIA HEVC)</option>
          <option value="h264_nvenc">Phần cứng (NVIDIA H264)</option>
          <option value="hevc_amf">Phần cứng (AMD HEVC)</option>
          <option value="h264_amf">Phần cứng (AMD H264)</option>
          <option value="hevc_qsv">Phần cứng (Intel HEVC)</option>
          <option value="h264_qsv">Phần cứng (Intel H264)</option>
        </select>
      </div>

      <div className="control-group">
        <label htmlFor="save-path-input">Lưu vào thư mục:</label>
        <div className="input-group">
          <input type="text" id="save-path-input" ref={refs.savePathInputRef} placeholder="Mặc định là thư mục 'output'" readOnly />
          <button id="browseButton" onClick={onBrowse} disabled={isRendering || isDownloadingUpdate}>Chọn</button>
        </div>
      </div>
      
      <hr />

      <div className="status-container">
        {/* <<< SỬA ĐỔI: Ưu tiên hiển thị thông báo update/render >>> */}
        <p className="status-text">{updateStatus || (isRendering ? statusText : 'Sẵn sàng')}</p>
        <div className="progress-bar-container">
            <div className="progress-bar" style={{ width: `${progress}%` }}></div>
        </div>
      </div>

      {/* --- NÚT UPDATE (HIỂN THỊ CÓ ĐIỀU KIỆN) --- */}

      {/* Hiển thị khi có update và CHƯA tải */}
      {isUpdateAvailable && !isDownloadingUpdate && !isUpdateDownloaded && (
        <div className="control-group action-buttons">
          <button onClick={onDownloadUpdate} style={{backgroundColor: '#28a745'}}>
            TẢI VỀ BẢN CẬP NHẬT
          </button>
        </div>
      )}

      {/* Hiển thị khi ĐÃ tải xong */}
      {isUpdateDownloaded && (
        <div className="control-group action-buttons">
          <button onClick={onInstallUpdate} style={{backgroundColor: '#ffc107', color: '#111'}}>
            KHỞI ĐỘNG LẠI ĐỂ CÀI ĐẶT
          </button>
        </div>
      )}

      {/* --- NÚT RENDER CHÍNH --- */}
      <div className="control-group action-buttons">
        <button 
          id="runButton" 
          onClick={onRunRender} 
          disabled={isRendering || isDownloadingUpdate || isUpdateAvailable || !videoQueue || videoQueue.length === 0}
        >
          {isRendering ? 'ĐANG RENDER HÀNG ĐỢI...' : `BẮT ĐẦU RENDER (${videoQueue?.length || 0} video)`}
        </button>
      </div>

      {/* Nút Reset / Hủy */}
      {(!isRendering && log.includes('--- Tiến trình kết thúc')) && !isUpdateAvailable && (
        <button id="newProjectButton" onClick={onReset}>Bắt đầu Project Mới</button>
      )}
      {isRendering && (
         <button id="newProjectButton" onClick={onReset} style={{backgroundColor: '#ff3b30'}}>HỦY HÀNG ĐỢI</button>
      )}
      </div>
      <div className="controls-pane-footer">
        <div className="log-container">
          <div className="log-header">
            <h3>Nhật ký xử lý:</h3>
            <button className="view-log-btn" onClick={onOpenLogModal}>Xem chi tiết</button>
          </div>
          <pre id="log-output" ref={refs.logOutputRef}>{log}</pre>
        </div>
      </div>
    </div>
  );
}

export default ControlsPane;