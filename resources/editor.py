import sys
import os
import subprocess
import json
import re
import argparse
import urllib.request
import shutil
import base64
import io
import threading
import math

# --- TỰ ĐỘNG CÀI ĐẶT yt-dlp NẾU THIẾU ---
def ensure_yt_dlp():
    """Tự động cài đặt yt-dlp nếu chưa có"""
    try:
        import yt_dlp
        return True
    except ImportError:
        print("STATUS: Đang cài đặt yt-dlp...", flush=True)
        try:
            # Cài đặt yt-dlp bằng pip
            subprocess.check_call([
                sys.executable, '-m', 'pip', 'install', '--quiet', '--upgrade', 'yt-dlp'
            ], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            print("STATUS: Đã cài đặt yt-dlp thành công!", flush=True)
            # Import lại sau khi cài đặt
            import yt_dlp
            return True
        except subprocess.CalledProcessError as e:
            print(f"PYTHON_ERROR: Không thể cài đặt yt-dlp. Vui lòng cài đặt thủ công bằng lệnh: pip install yt-dlp", file=sys.stderr, flush=True)
            return False
        except Exception as e:
            print(f"PYTHON_ERROR: Lỗi khi cài đặt yt-dlp: {e}", file=sys.stderr, flush=True)
            return False

if sys.stdout.encoding != 'utf-8': sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
if sys.stderr.encoding != 'utf-8': sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')


if sys.platform == 'win32':
    os.environ['PYTHONIOENCODING'] = 'utf-8'
    os.environ['PYTHONUTF8'] = '1'
    # Đảm bảo console output dùng UTF-8 trên Windows
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    if hasattr(sys.stderr, 'reconfigure'):
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')

# --- PATCH subprocess.Popen để luôn dùng UTF-8 encoding ---
# Fix quan trọng: yt-dlp gọi subprocess internally mà không set encoding
_original_popen = subprocess.Popen
class UTF8Popen(_original_popen):
    def __init__(self, *args, **kwargs):
        # Nếu text=True hoặc universal_newlines=True nhưng không có encoding
        if (kwargs.get('text') or kwargs.get('universal_newlines')) and 'encoding' not in kwargs:
            kwargs['encoding'] = 'utf-8'
            kwargs['errors'] = 'replace'  # Ignore các ký tự không decode được
        super().__init__(*args, **kwargs)
subprocess.Popen = UTF8Popen

# --- CÁC HÀM TIỆN ÍCH ---
def get_executable_path(name, resources_path):
    executable_name = name if sys.platform != 'win32' else f"{name}.exe"
    return os.path.join(resources_path, executable_name)

def sanitize_filename(name):
    return re.sub(r'[\\/*?:"<>|]', "", name)

def hex_to_ffmpeg_color(hex_color, alpha='ff'):
    try:
        hex_color = hex_color.lstrip('#')
        if len(hex_color) != 6: raise ValueError
        return f"0x{hex_color}{alpha}"
    except:
        return "0xFFFFFFFF"

def ffmpeg_safe_path(path):
    path = path.replace("\\", "/")
    if sys.platform == "win32":
        return path.replace(":", "\\:")
    return path

# --- LOGIC TẢI XUỐNG BẰNG THƯ VIỆN YT-DLP ---
# Lưu ý: yt_dlp sẽ được import sau khi setup path trong __main__

def ytdlp_progress_hook(d):
    # Gửi % download (đã bị App.jsx ẩn đi)
    if d['status'] == 'downloading':
        try:
            percent_str = d.get('_percent_str', '0.0%').replace('%','').strip()
            percent = float(percent_str)
            print(f"PROGRESS:DOWNLOAD:{percent}", flush=True)
        except (ValueError, TypeError): pass
    elif d['status'] == 'finished':
        print("PROGRESS:DOWNLOAD:100", flush=True)

def fetch_video_metadata(url, cookies_path):
    ydl_opts = {
        'quiet': True, 
        'no_warnings': True, 
        'noplaylist': True,
        'encoding': 'utf-8',  # Force UTF-8 encoding
    }
    if cookies_path and os.path.exists(cookies_path): ydl_opts['cookiefile'] = cookies_path
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl: return ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as e:
        if 'HTTP Error 403' in str(e):
            print(f"PYTHON_ERROR: Video yêu cầu cookies. {e}", file=sys.stderr, flush=True)
            raise Exception(f"Video yêu cầu cookies: {e}")
        print(f"PYTHON_ERROR: {e}", file=sys.stderr, flush=True)
        raise Exception(f"Lỗi tải metadata: {e}")
    except Exception as e:
        # Bắt các lỗi encoding khác
        print(f"PYTHON_ERROR: {e}", file=sys.stderr, flush=True)
        raise Exception(f"Lỗi không xác định: {e}")

def download_main_video(url, ffmpeg_path, dest_path, cookies_path):
    output_template = os.path.splitext(dest_path)[0]
    
    ydl_opts = {
        'format': 'bestvideo+bestaudio/best', 
        'merge_output_format': 'mp4',
        'outtmpl': f'{output_template}.%(ext)s',
        'ffmpeg_location': os.path.dirname(ffmpeg_path),
        'progress_hooks': [ytdlp_progress_hook], 
        'concurrent_fragments': 10, 
        'noplaylist': True,
        'quiet': True, # Tắt log % download
        'no_warnings': True, # Tắt log cảnh báo
        'encoding': 'utf-8',  # Force UTF-8 encoding
    }
    
    if cookies_path and os.path.exists(cookies_path): ydl_opts['cookiefile'] = cookies_path
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl: ydl.download([url])
        final_dest_path_with_ext = f"{output_template}.mp4"
        if os.path.exists(final_dest_path_with_ext) and final_dest_path_with_ext != dest_path:
             os.rename(final_dest_path_with_ext, dest_path)
    except yt_dlp.utils.DownloadError as e:
        if 'HTTP Error 403' in str(e):
            print(f"PYTHON_ERROR: Video yêu cầu cookies. {e}", file=sys.stderr, flush=True)
            raise Exception(f"Video yêu cầu cookies: {e}")
        print(f"PYTHON_ERROR: {e}", file=sys.stderr, flush=True)
        raise Exception(f"Lỗi tải video: {e}")
    except Exception as e:
        # Bắt các lỗi encoding khác
        print(f"PYTHON_ERROR: {e}", file=sys.stderr, flush=True)
        raise Exception(f"Lỗi không xác định khi tải video: {e}")

# --- CÁC HÀM XỬ LÝ FFMPEG ---
def run_command_with_live_output(cmd, total_duration=None):
    creationflags = subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0
    process = subprocess.Popen(
        cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        encoding='utf-8', errors='replace', creationflags=creationflags
    )
    stdout_output, stderr_output = [], []
    ffmpeg_time_regex = re.compile(r"time=(\d{2}):(\d{2}):(\d{2})\.(\d{2})")
    
    def stream_reader(stream, output_list, is_stderr=False):
        for line in iter(stream.readline, ''):
            trimmed_line = line.strip()
            output_list.append(trimmed_line)
            
            if total_duration and is_stderr:
                match = ffmpeg_time_regex.search(trimmed_line)
                if match:
                    h, m, s, ms = map(int, match.groups())
                    current_time_seconds = h * 3600 + m * 60 + s + ms / 100
                    percent = min(100, (current_time_seconds / total_duration) * 100)
                    print(f"PROGRESS:RENDER:{'%.2f' % percent}", flush=True)
                    continue
            
            if trimmed_line and not is_stderr: 
                print(trimmed_line, flush=True)
                
    stdout_thread = threading.Thread(target=stream_reader, args=(process.stdout, stdout_output))
    stderr_thread = threading.Thread(target=stream_reader, args=(process.stderr, stderr_output, True))
    stdout_thread.start(); stderr_thread.start(); stdout_thread.join(); stderr_thread.join()
    process.wait()
    
    if process.returncode != 0:
        for line in stderr_output:
            if line: print(f"FFMPEG_ERROR: {line}", flush=True)
        raise subprocess.CalledProcessError(process.returncode, cmd, output='\n'.join(stdout_output), stderr='\n'.join(stderr_output))

def download_thumbnail(thumbnail_url, dest_path):
    urllib.request.urlretrieve(thumbnail_url, dest_path)
    if not os.path.exists(dest_path): raise FileNotFoundError("Could not download thumbnail")

def get_video_duration(video_path, ffprobe_path):
    """Lấy thời lượng video từ file bằng ffprobe"""
    try:
        cmd = [
            ffprobe_path, '-v', 'error', '-show_entries', 'format=duration',
            '-of', 'default=noprint_wrappers=1:nokey=1', video_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8')
        duration = float(result.stdout.strip())
        return duration
    except Exception as e:
        print(f"PYTHON_ERROR: Không thể lấy thời lượng video: {e}", file=sys.stderr, flush=True)
        raise Exception(f"Không thể lấy thời lượng video: {e}")

def process_video(url, file_path, num_parts, save_path, part_duration, encoder, resources_path, user_data_path):
    # Đảm bảo output_dir dùng user_data_path nếu save_path rỗng
    output_dir = save_path or os.path.join(user_data_path, "output")
    
    # Đảm bảo temp_dir LUÔN dùng user_data_path
    temp_dir = os.path.join(user_data_path, "temp_files")
    
    # Tạo các thư mục an toàn này
    os.makedirs(output_dir, exist_ok=True)
    os.makedirs(temp_dir, exist_ok=True)
    
    ffmpeg_path = get_executable_path("ffmpeg", resources_path)
    ffprobe_path = get_executable_path("ffprobe", resources_path)
    user_cookie_path = os.path.join(user_data_path, 'cookies.txt')
    cookies_path_to_use = user_cookie_path if os.path.exists(user_cookie_path) else ""

    try:
        # Xác định nguồn video (file hoặc URL)
        if file_path:
            print("STATUS: Đang xử lý video từ file...", flush=True)
            if not os.path.exists(file_path):
                raise Exception(f"File không tồn tại: {file_path}")
            main_video_path = file_path
            # Lấy tên file không có extension để đặt tên output
            base_name = os.path.splitext(os.path.basename(file_path))[0]
            sanitized_title = sanitize_filename(base_name)
            # Lấy thời lượng từ file
            print("STATUS: Lấy thông tin video...", flush=True)
            total_duration = get_video_duration(main_video_path, ffprobe_path)
        elif url:
            print("STATUS: Lấy thông tin video...", flush=True)
            video_info = fetch_video_metadata(url, cookies_path_to_use)
            title, video_id, total_duration = video_info['title'], video_info['id'], video_info.get('duration', 0)
            if not total_duration: raise Exception("Could not get video duration.")
            sanitized_title = sanitize_filename(title)
            
            print("STATUS: Tải video chính...", flush=True)
            main_video_path = os.path.join(temp_dir, f"{video_id}.mp4")
            if not os.path.exists(main_video_path):
                 download_main_video(url, ffmpeg_path, main_video_path, cookies_path_to_use)
        else:
            raise Exception("Phải cung cấp URL hoặc file_path")
        
        try:
            part_duration = float(part_duration)
        except ValueError:
            part_duration = 0.0

        if part_duration <= 0: 
            actual_num_parts = num_parts
            part_duration = total_duration / num_parts 
        else:
            total_parts_by_duration = math.ceil(total_duration / part_duration)
            actual_num_parts = min(num_parts, total_parts_by_duration)
        
        actual_num_parts = int(actual_num_parts)
        
        for i in range(actual_num_parts):
            part_num = i + 1
            start_time = i * part_duration
            
            output_path = os.path.join(output_dir, f"{sanitized_title}_Part_{part_num}.mp4")
            print(f"STATUS: Cắt Part {part_num}/{actual_num_parts}...", flush=True)
            
            # Lệnh ffmpeg đơn giản để cắt video
            cmd = [
                ffmpeg_path, '-y', 
                '-hide_banner', 
                '-loglevel', 'error', 
                '-i', main_video_path,
                '-ss', str(start_time),
                '-t', str(part_duration),
                '-c', 'copy'  # Copy stream để nhanh hơn, không re-encode
            ]
            
            # Nếu encoder không phải copy, dùng encoder được chỉ định
            if encoder != 'copy':
                cmd = [
                    ffmpeg_path, '-y', 
                    '-hide_banner', 
                    '-loglevel', 'error', 
                    '-i', main_video_path,
                    '-ss', str(start_time),
                    '-t', str(part_duration)
                ]
                if 'nvenc' in encoder: 
                    cmd += ['-c:v', encoder, '-preset', 'p5', '-cq', '23', '-b:v', '0']
                elif 'amf' in encoder: 
                    cmd += ['-c:v', encoder, '-quality', 'balanced', '-qp', '23']
                elif 'qsv' in encoder: 
                    cmd += ['-c:v', encoder, '-preset', 'medium', '-global_quality', '23']
                else: 
                    cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-threads', '4']
                cmd += ['-c:a', 'aac', '-b:a', '192k']
            
            cmd.append(output_path)
            
            run_command_with_live_output(cmd, total_duration=part_duration)
            print(f"RESULT:{output_path}", flush=True)
            
        print("STATUS: Hoàn tất tất cả các phần!", flush=True)
        print("LINK_SUCCESS", flush=True)
    except Exception as e:
        error_msg = str(e)
        print(f"PYTHON_ERROR: {error_msg}", file=sys.stderr, flush=True)
        print(f"LINK_ERROR: {error_msg}", flush=True)
    finally:
        # Chỉ xóa temp_dir nếu là URL (file từ máy tính không cần xóa)
        if url and os.path.exists(temp_dir): 
            try:
                shutil.rmtree(temp_dir)
            except Exception as e:
                print(f"WARNING: Không thể xóa thư mục tạm: {e}", flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Video Processing Script")
    parser.add_argument('--resources-path', required=True)
    parser.add_argument('--user-data-path', required=True)
    parser.add_argument('--url', type=str, default=None)
    parser.add_argument('--file-path', type=str, default=None)
    parser.add_argument('--parts', type=int, default=1)
    parser.add_argument('--save-path', type=str, default="")
    parser.add_argument('--part-duration', type=str, default="0")
    parser.add_argument('--encoder', type=str, default='copy')
    args = parser.parse_args()
    
    # Kiểm tra phải có URL hoặc file_path
    if not args.url and not args.file_path:
        print("PYTHON_ERROR: Phải cung cấp --url hoặc --file-path", file=sys.stderr, flush=True)
        sys.exit(1)
    
    # Tự động cài đặt yt-dlp nếu chưa có (chỉ cần khi có URL)
    if args.url:
        if not ensure_yt_dlp():
            sys.exit(1)
        import yt_dlp
    
    try:
        process_video(args.url, args.file_path, args.parts, args.save_path, args.part_duration, args.encoder, args.resources_path, args.user_data_path)
        sys.exit(0)  # Thành công
    except Exception as e:
        # Lỗi đã được xử lý trong process_video, chỉ cần exit với code lỗi
        sys.exit(1)  # Lỗi
