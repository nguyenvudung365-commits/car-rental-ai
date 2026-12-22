import React, { useState, useEffect, useRef } from 'react';
import { FiMessageSquare, FiX, FiSend, FiArrowUpRight, FiChevronRight } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { formatCurrency } from '../utils/formatCurrency';

const QUICK_PROMPTS = ['Gia đình 7 người đi Đà Lạt cuối tuần', 'Xe số tự động dưới 700k/ngày', 'Chính sách hủy đơn thế nào?'];

const ChatWidget = ({ isOpen, setIsOpen }) => {
  const [messages, setMessages] = useState([
    {
      role: 'ai',
      text: 'Chào bạn! Bạn cần xe mấy chỗ, đi ngày nào và muốn thuê với giá bao nhiêu?',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);

  const toggleRef = useRef(null);
  const messagesRef = useRef(null);
  const closeChat = () => {
    setIsOpen(false);
    toggleRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const list = messagesRef.current;
    if (!list || messages.length === 1) return;
    // Khi câu trả lời dài hơn khung chat, bắt đầu ở dòng đầu của câu trả lời.
    list.scrollTop = list.scrollHeight - Math.max(list.clientHeight, list.lastElementChild.offsetHeight + 24);
  }, [messages, loading, isOpen]);

  // Xử lý gửi tin nhắn tới API backend
  const handleSendMessage = async (e, preset) => {
    if (e) e.preventDefault();

    const trimmed = (preset ?? inputText).trim();
    if (!trimmed || loading) return;

    // Thêm tin nhắn của người dùng vào giao diện
    const userMessage = { role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMessage]);
    setInputText('');
    setLoading(true);

    try {
      // Gửi kèm 6 lượt gần nhất để trợ lý hiểu ngữ cảnh (bỏ lời chào mặc định).
      const history = messages.slice(1).slice(-6).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
      const response = await axiosClient.post('/ai/chat', { message: trimmed, history });
      const data = response?.data !== undefined ? response.data : response;

      if (data?.IsError ?? data?.isError) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'ai',
            text: 'Trợ lý AI tạm thời không khả dụng. Bạn vui lòng thử lại sau.',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'ai',
            text: data?.Reply || data?.reply || 'Xin lỗi, tôi chưa nhận được câu trả lời cụ thể.',
            cars: data?.SuggestedCars || [],
          },
        ]);
      }
    } catch (error) {
      // Xử lý khi gặp sự cố mạng hoặc server không phản hồi
      console.error('Lỗi khi gọi API /ai/chat:', error);
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: 'Không thể kết nối đến AI, vui lòng thử lại',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="chat-widget-wrapper" aria-label="Hộp thoại trợ lý AI"
      onKeyDown={e => { if (isOpen && e.key === 'Escape') closeChat(); }}>
      {/* Cửa sổ chat mở rộng */}
      {isOpen && (
        <div className="chat-window" role="dialog" aria-labelledby="chat-title">
          {/* Tiêu đề cửa sổ chat */}
          <div className="chat-header">
            <div className="chat-header-title">
              <img src="/mark.svg" width="36" height="36" alt="" />
              <span id="chat-title">Trợ lý AI Car Rental</span>
            </div>
            <button
              type="button"
              className="chat-close-btn"
              onClick={closeChat}
              aria-label="Đóng hộp chat"
            >
              <FiX size={20} />
            </button>
          </div>

          {/* Danh sách tin nhắn */}
          <div ref={messagesRef} className="chat-messages" role="log" aria-label="Cuộc trò chuyện">
            {messages.map((msg, index) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={index}
                  className={`chat-message-row ${isUser ? 'message-user' : 'message-ai'}`}
                >
                  <div className="message-bubble">
                    <p className="message-text" style={{ whiteSpace: 'pre-line' }}>{msg.text}</p>
                    {msg.cars?.length > 0 && (
                      <div className="chat-cars">
                        {msg.cars.map((c) => (
                          <Link key={c.Id} to={`/cars/${c.Id}`} className="chat-car" onClick={() => setIsOpen(false)}>
                            <strong>{c.Name}</strong>
                            <span>{c.Seats} chỗ · {formatCurrency(c.PricePerDay)}/ngày{c.Rating ? ` · ★ ${Number(c.Rating).toFixed(1)}` : ''}</span>
                            <FiChevronRight aria-hidden="true" />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Hiển thị hiệu ứng tải khi AI đang suy nghĩ */}
            {loading && (
              <div className="chat-message-row message-ai">
                <div className="message-bubble loading-bubble" role="status" aria-label="Trợ lý đang trả lời">
                  <span className="typing-dot"></span>
                  <span className="typing-dot"></span>
                  <span className="typing-dot"></span>
                </div>
              </div>
            )}

            {messages.length === 1 && !loading && (
              <div className="chat-quick">
                {QUICK_PROMPTS.map((q) => (
                  <button key={q} type="button" onClick={() => handleSendMessage(null, q)}>
                    {q}<FiArrowUpRight aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}

          </div>

          {/* Form nhập nội dung tin nhắn */}
          <form className="chat-input-form" onSubmit={handleSendMessage}>
            <input
              type="text"
              autoFocus
              className="chat-input"
              placeholder="Hỏi về xe, giá, ngày thuê..."
              maxLength={1000}
              aria-label="Nội dung tin nhắn"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={loading}
            />
            <button
              type="submit"
              className="chat-send-btn"
              disabled={loading || !inputText.trim()}
              aria-label="Gửi tin nhắn"
            >
              <FiSend size={18} />
            </button>
          </form>
        </div>
      )}

      <button
        ref={toggleRef}
        type="button"
        aria-expanded={isOpen}
        className={`chat-bubble-toggle ${isOpen ? 'active' : ''}`}
        onClick={() => setIsOpen(!isOpen)}
        aria-label={isOpen ? 'Đóng chat' : 'Mở chat với AI'}
      >
        {isOpen ? <FiX size={26} /> : <FiMessageSquare size={26} />}
      </button>
    </aside>
  );
};

export default ChatWidget;
