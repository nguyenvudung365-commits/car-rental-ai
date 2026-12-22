import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import CarImportModal from '../../components/CarImportModal';
import Modal from '../../components/Modal';
import axiosClient from '../../api/axiosClient';
import { carTypeLabel, carStatusLabel, normalizeCarType, normalizeCarStatus, normalizeTransmission, normalizeFuelType, TRANSMISSIONS, FUEL_TYPES, transmissionLabel, fuelLabel } from '../../utils/carLabels';
import CarImagesManager from '../../components/CarImagesManager';
import useAuth from '../../auth/AuthContext';
import { card, th, td, apiMessage } from '../../utils/adminUi';
import '../../styles/fleet.css';

/**
 * Trang Quản lý xe cho Admin/Staff (CRAI-36)
 * - Danh sách xe: GET /cars
 * - Thêm xe: POST /cars
 * - Sửa xe: PUT /cars/:id
 * - Xóa xe: DELETE /cars/:id (backend chặn xóa xe đang thuê)
 */
const CAR_TYPES = { Sedan: 1, SUV: 2, Hatchback: 3, MPV: 4, Pickup: 5, Luxury: 6 };
const CAR_STATUSES = { SanSang: 1, DangThue: 2, BaoTri: 3, NgungHoatDong: 4, ChoDuyet: 5 };

const EMPTY_FORM = {
  carType: 'Sedan',
  brand: '',
  model: '',
  licensePlate: '',
  seats: 4,
  carAgeYears: 0,
  basePricePerDay: '',
  overridePrice: '',
  status: 'SanSang',
  description: '',
  transmission: '',
  fuelType: '',
  manufactureYear: '',
  branchId: '',
  pricePerHour: '',
  securityDeposit: '',
};

const reveal = (target, block = 'start') => {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block, behavior: 'instant' });
};

const AdminCarsPage = () => {
  const isAdmin = useAuth?.()?.user?.role === 'Admin';
  const [cars, setCars] = useState([]);
  const [branches, setBranches] = useState([]);
  useEffect(() => { axiosClient.get('/branches').then((r) => setBranches(r.data || [])).catch(() => setBranches([])); }, []);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 10;

  const [form, setForm] = useState(EMPTY_FORM);
  const [editor, setEditor] = useState(null);
  const editingId = editor?.id;
  const formRef = useRef(null);
  const imagesRef = useRef(null);
  const addRef = useRef(null);
  const feedbackRef = useRef(null);
  const [showImport, setShowImport] = useState(false);
  const [pending, setPending] = useState(null);
  const [approving, setApproving] = useState(null);
  const [approvalError, setApprovalError] = useState('');

  const [notification, setNotification] = useState(null);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useLayoutEffect(() => {
    if (editor) reveal(editor.images ? imagesRef.current : formRef.current);
  }, [editor]);

  useEffect(() => {
    if (notification || error) reveal(feedbackRef.current);
  }, [notification, error]);

  useEffect(() => {
    if (!notification) return undefined;
    const timer = setTimeout(() => setNotification(null), 4000);
    return () => clearTimeout(timer);
  }, [notification]);

  const fetchCars = useCallback(async () => {
    try {
      setListError('');
      setLoading(true);
      const response = await axiosClient.get('/cars', { params: { page, pageSize } });
      setCars(response.data?.items || []);
      setTotal(response.data?.total || 0);
    } catch (err) {
      console.error('Lỗi khi tải danh sách xe:', err);
      setListError('Không thể tải danh sách xe.');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchCars();
  }, [fetchCars]);

  const openCreate = () => {
    setEditor({});
    setForm(EMPTY_FORM);
    setNotification(null);
    setError(null);
    setFieldErrors({});
  };

  const openEdit = (car, trigger, images = false) => {
    const id = car.Id ?? car.id;
    setEditor({ id, trigger, images, plate: car.LicensePlate ?? car.licensePlate });
    setNotification(null);
    setError(null);
    if (editingId === id) return;
    setForm({
      carType: normalizeCarType(car.CarType ?? car.carType),
      brand: car.Brand ?? car.brand ?? '',
      model: car.Model ?? car.model ?? '',
      licensePlate: car.LicensePlate ?? car.licensePlate ?? '',
      seats: car.Seats ?? car.seats ?? 4,
      carAgeYears: car.CarAgeYears ?? car.carAgeYears ?? 0,
      basePricePerDay: car.BasePricePerDay ?? car.basePricePerDay ?? '',
      overridePrice: car.OverridePrice ?? car.overridePrice ?? '',
      status: normalizeCarStatus(car.Status ?? car.status) || 'SanSang',
      description: car.Description ?? car.description ?? '',
      transmission: normalizeTransmission(car.Transmission ?? car.transmission),
      fuelType: normalizeFuelType(car.FuelType ?? car.fuelType),
      manufactureYear: car.ManufactureYear ?? car.manufactureYear ?? '',
      branchId: car.BranchId ?? car.branchId ?? '',
      pricePerHour: car.PricePerHour ?? car.pricePerHour ?? '',
      securityDeposit: car.SecurityDeposit ?? car.securityDeposit ?? '',
    });
    setFieldErrors({});
  };

  const cancelEdit = () => {
    setEditor(null);
    setError(null);
    requestAnimationFrame(() => reveal(editor.trigger?.isConnected ? editor.trigger : addRef.current, 'center'));
  };

  const setField = (name) => (e) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    setFieldErrors((f) => ({ ...f, [name]: '' }));
  };

  const field = (name) => ({
    name, value: form[name], onChange: setField(name),
    onBlur: () => setFieldErrors((f) => ({ ...f, [name]: validate()[name] || '' })),
    'aria-invalid': Boolean(fieldErrors[name]),
    'aria-describedby': fieldErrors[name] ? `error-${name}` : undefined,
  });
  const fieldError = (name) =>
    fieldErrors[name] ? <span id={`error-${name}`} role="alert" className="field-error">{fieldErrors[name]}</span> : null;

  const showErrors = (errors) => {
    setFieldErrors(errors);
    requestAnimationFrame(() => reveal(formRef.current?.querySelector('[aria-invalid="true"]'), 'center'));
  };

  const validate = () => {
    const e = {};
    if (!form.brand.trim()) e.brand = 'Hãng xe không được để trống.';
    if (!form.model.trim()) e.model = 'Dòng xe không được để trống.';
    if (!form.licensePlate.trim()) e.licensePlate = 'Biển số không được để trống.';
    else if (!/^[0-9]{2}[A-Za-z][A-Za-z0-9]?[-\s.]?[0-9.\-\s]{4,8}$/.test(form.licensePlate.trim()))
      e.licensePlate = 'Biển số không đúng định dạng (ví dụ: 51A-123.45).';
    if (!Number.isInteger(Number(form.seats)) || Number(form.seats) < 1 || Number(form.seats) > 16) e.seats = 'Số chỗ phải từ 1 đến 16.';
    if (!Number.isInteger(Number(form.carAgeYears)) || Number(form.carAgeYears) < 0 || Number(form.carAgeYears) > 50) e.carAgeYears = 'Tuổi xe phải từ 0 đến 50.';
    if (!(Number(form.basePricePerDay) >= 1)) e.basePricePerDay = 'Giá thuê gốc mỗi ngày phải lớn hơn 0.';
    if (isAdmin && form.pricePerHour !== '' && !(form.pricePerHour >= 1 && form.pricePerHour <= 100000000)) e.pricePerHour = 'Giá giờ phải từ 1 đến 100.000.000 VNĐ.';
    if (isAdmin && form.securityDeposit !== '' && !(form.securityDeposit >= 0 && form.securityDeposit <= 1000000000)) e.securityDeposit = 'Tiền cọc phải từ 0 đến 1.000.000.000 VNĐ.';
    if (isAdmin && form.overridePrice !== '' && !(form.overridePrice >= 1)) e.overridePrice = 'Giá ghi đè phải lớn hơn 0.';
    const y = Number(form.manufactureYear);
    if (form.manufactureYear !== '' && (!Number.isInteger(y) || y < 1990 || y > new Date().getFullYear() + 1)) e.manufactureYear = 'Năm sản xuất không hợp lệ.';
    return e;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    const errors = validate();
    if (Object.keys(errors).length > 0) return showErrors(errors);
    setFieldErrors({});

    // API dùng PascalCase và enum dạng số
    const body = {
      CarType: CAR_TYPES[form.carType],
      Brand: form.brand.trim(),
      Model: form.model.trim(),
      LicensePlate: form.licensePlate.trim(),
      Seats: Number(form.seats),
      CarAgeYears: Number(form.carAgeYears),
      BasePricePerDay: Number(form.basePricePerDay),
      Description: form.description.trim() || null,
      Transmission: TRANSMISSIONS[form.transmission] ?? null,
      FuelType: FUEL_TYPES[form.fuelType] ?? null,
      ManufactureYear: form.manufactureYear === '' ? null : Number(form.manufactureYear),
      BranchId: form.branchId === '' ? null : Number(form.branchId),
      // Giá giờ chỉ Admin được đặt; Staff gửi null (backend chặn nếu khác giá cũ)
      PricePerHour: isAdmin && form.pricePerHour !== '' ? Number(form.pricePerHour) : null,
      SecurityDeposit: isAdmin && form.securityDeposit !== '' ? Number(form.securityDeposit) : null,
    };

    try {
      setPending('save');
      if (editingId) {
        await axiosClient.put(`/cars/${editingId}`, {
          ...body,
          OverridePrice: form.overridePrice === '' || form.overridePrice == null ? null : Number(form.overridePrice),
          Status: CAR_STATUSES[form.status],
        });
      } else {
        await axiosClient.post('/cars', body);
      }
      setNotification(editingId ? 'Đã cập nhật xe.' : isAdmin ? 'Đã thêm xe mới.' : 'Đã gửi xe mới, đang chờ Admin duyệt.');
      setEditor(null);
      await fetchCars();
    } catch (err) {
      console.error('Lỗi khi lưu xe:', err);
      if (err.response?.status === 403) {
        setError(apiMessage(err, 'Bạn không có quyền thực hiện thao tác này.'));
      } else if (err.response?.data?.code === 'PLATE_EXISTS') {
        showErrors({ licensePlate: apiMessage(err, 'Biển số đã tồn tại.') });
      } else {
        setError(apiMessage(err, 'Không thể lưu xe. Vui lòng thử lại.'));
      }
    } finally {
      setPending(null);
    }
  };

  const handleDelete = async (car) => {
    const id = car.Id ?? car.id;
    if (!window.confirm(`Xóa xe ${car.Brand ?? car.brand} ${car.Model ?? car.model}?`)) return;
    try {
      setPending('delete');
      setNotification(null);
      setError(null);
      await axiosClient.delete(`/cars/${id}`);
      if (id === editingId) setEditor(null);
      setNotification('Đã xóa xe.');
      if (cars.length === 1 && page > 1) setPage(page - 1);
      else await fetchCars();
    } catch (err) {
      console.error('Lỗi khi xóa xe:', err);
      setError(apiMessage(err, 'Không thể xóa xe (xe đang thuê hoặc đã có đơn).'));
    } finally {
      setPending(null);
    }
  };

  const handleApprove = async e => {
    e.preventDefault();
    const id = approving.Id ?? approving.id;
    const input = e.currentTarget.elements.price.value;
    setNotification(null);
    const price = input.trim() === '' ? null : Number(input);
    try {
      setPending('approve');
      setApprovalError('');
      setError(null);
      await axiosClient.post(`/cars/${id}/approve`, price === null ? {} : { BasePricePerDay: price });
      setApproving(null);
      if (id === editingId) setEditor(null);
      setNotification('Đã duyệt xe.');
      await fetchCars();
    } catch (err) {
      setApprovalError(apiMessage(err, 'Không thể duyệt xe.'));
    } finally {
      setPending(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="fleet-page">
      {approving && <Modal title={`Duyệt xe ${approving.LicensePlate}`} onClose={() => setApproving(null)} busy={!!pending}>
        <p className="sub">{approving.Brand} {approving.Model} · Giá đề xuất: {Number(approving.BasePricePerDay).toLocaleString('vi-VN')} ₫/ngày</p>
        <form onSubmit={handleApprove}>
          <label className="form-label">Giá thuê gốc / ngày (VNĐ)
            <input className="form-input" name="price" type="number" min="1" placeholder="Để trống để giữ giá đề xuất" />
          </label>
          {approvalError && <p className="form-error" role="alert">{approvalError}</p>}
          <div className="cx-modal-actions">
            <button type="button" className="btn" disabled={!!pending} onClick={() => setApproving(null)}>Hủy</button>
            <button className="btn btn-primary" disabled={!!pending}>Duyệt xe</button>
          </div>
        </form>
      </Modal>}
      <div className="fleet-header">
        <div>
          <h1>Quản lý xe</h1>
          <p className="text-muted">{isAdmin ? 'Thêm, sửa, duyệt và xóa xe trong hệ thống.' : 'Thêm và sửa xe. Xe mới sẽ ở trạng thái Chờ duyệt cho đến khi Admin duyệt.'}</p>
        </div>
        {!editor && (
          <div className="fleet-actions">
            <button type="button" className="btn" disabled={!!pending} onClick={() => setShowImport(true)}>Nhập từ Excel</button>
            <button ref={addRef} type="button" className="btn btn-primary" disabled={!!pending} onClick={openCreate}>+ Thêm xe</button>
          </div>
        )}
        {showImport && <CarImportModal isAdmin={isAdmin} onClose={() => setShowImport(false)} onImported={() => fetchCars()} />}
      </div>

      {(notification || error) && (
        <div ref={feedbackRef} tabIndex={-1}>
          {notification && <div className="alert alert-success" role="status">{notification}</div>}
          {error && <div className="alert alert-error" role="alert">{error}</div>}
        </div>
      )}

      {editor && (
        <form ref={formRef} tabIndex={-1} aria-labelledby="car-form-title" className="fleet-form" onSubmit={handleSubmit} noValidate style={card}>
          <h2 id="car-form-title">{editingId ? 'Sửa thông tin xe' : 'Thêm xe mới'}</h2>
          <fieldset className="fleet-fields" disabled={!!pending}>
            <label>Loại xe
              <select value={form.carType} onChange={setField('carType')}>
                {Object.keys(CAR_TYPES).map((k) => <option key={k} value={k}>{carTypeLabel(k)}</option>)}
              </select>
            </label>
            <label>Hãng
              <input {...field('brand')} required />
              {fieldError('brand')}
            </label>
            <label>Dòng xe
              <input {...field('model')} required />
              {fieldError('model')}
            </label>
            <label>Biển số
              <input {...field('licensePlate')} placeholder="51A-123.45" required />
              {fieldError('licensePlate')}
            </label>
            <label>Số chỗ
              <input {...field('seats')} type="number" min="1" max="16" />
              {fieldError('seats')}
            </label>
            <label>Tuổi xe (năm)
              <input {...field('carAgeYears')} type="number" min="0" max="50" />
              {fieldError('carAgeYears')}
            </label>
            <label>Chi nhánh
              <select value={form.branchId} onChange={setField('branchId')}>
                <option value="">{editingId ? 'Giữ nguyên chi nhánh' : 'Chưa gán'}</option>
                {branches.map((b) => <option key={b.Id} value={b.Id}>{b.Name}</option>)}
              </select>
            </label>
            {isAdmin && (
              <label>Giá thuê theo giờ (VNĐ)
                <input {...field('pricePerHour')} type="number" min="1" max="100000000" placeholder={editingId ? 'Để trống để giữ giá hiện tại' : 'Để trống nếu chỉ thuê theo ngày'} />
                {fieldError('pricePerHour')}
              </label>
            )}
            {isAdmin && (
              <label>Tiền cọc bảo đảm (VNĐ)
                <input {...field('securityDeposit')} type="number" min="0" max="1000000000" placeholder={editingId ? 'Giữ nguyên nếu để trống' : 'Không yêu cầu cọc'} />
                {fieldError('securityDeposit')}
              </label>
            )}
            <label>{isAdmin || !editingId ? 'Giá thuê gốc / ngày (VNĐ)' : 'Giá thuê gốc / ngày (chỉ Admin sửa)'}{!isAdmin && !editingId ? ' - giá đề xuất' : ''}
              <input {...field('basePricePerDay')} type="number" min="1" required readOnly={!isAdmin && Boolean(editingId)} />
              {fieldError('basePricePerDay')}
            </label>
            {editingId && (
              <label>Giá ghi đè / ngày (VNĐ){isAdmin ? '' : ' (chỉ Admin sửa)'}
                <input {...field('overridePrice')} type="number" min="1" readOnly={!isAdmin} placeholder="Để trống = dùng giá gốc" />
                {fieldError('overridePrice')}
              </label>
            )}
            <label>Hộp số
              <select value={form.transmission} onChange={setField('transmission')}>
                <option value="">— Chưa rõ —</option>
                {Object.keys(TRANSMISSIONS).map((k) => <option key={k} value={k}>{transmissionLabel(k)}</option>)}
              </select>
            </label>
            <label>Nhiên liệu
              <select value={form.fuelType} onChange={setField('fuelType')}>
                <option value="">— Chưa rõ —</option>
                {Object.keys(FUEL_TYPES).map((k) => <option key={k} value={k}>{fuelLabel(k)}</option>)}
              </select>
            </label>
            <label>Năm sản xuất
              <input {...field('manufactureYear')} type="number" min="1990" />
              {fieldError('manufactureYear')}
            </label>
            {editingId && (
              <label>Trạng thái
                <select value={form.status} onChange={setField('status')} disabled={form.status === 'ChoDuyet'}>
                  {Object.keys(CAR_STATUSES).filter((k) => k !== 'ChoDuyet' || form.status === 'ChoDuyet').map((k) => <option key={k} value={k}>{carStatusLabel(k)}</option>)}
                </select>
              </label>
            )}
            <label className="fleet-wide">Mô tả
              <textarea rows={3} value={form.description} onChange={setField('description')} />
            </label>
          </fieldset>
          {editingId ? (
            <section ref={imagesRef} tabIndex={-1} className="fleet-images" aria-label={`Ảnh xe ${editor.plate}`}>
              <p className="text-muted"><strong>{editor.plate}</strong> · Thay đổi ảnh được lưu ngay, kể cả khi hủy sửa xe.</p>
              <CarImagesManager key={editingId} carId={editingId} />
            </section>
          ) : <p className="text-muted mt-3">Lưu xe xong sẽ thêm được ảnh.</p>}
          <div className="fleet-actions fleet-save">
            <button type="submit" className="btn btn-primary" disabled={!!pending}>{pending === 'save' ? 'Đang lưu...' : 'Lưu'}</button>
            <button type="button" className="btn" onClick={cancelEdit} disabled={!!pending}>Hủy</button>
          </div>
        </form>
      )}

      <div className="fleet-list" style={card}>
        {loading ? (
          <p role="status">Đang tải xe…</p>
        ) : listError ? (
          <p role="alert" className="form-error">{listError} <button type="button" className="link-btn" onClick={fetchCars}>Thử lại</button></p>
        ) : cars.length === 0 ? (
          <p>Chưa có xe nào.</p>
        ) : (
          <table className="fleet-table">
            <thead>
              <tr>
                <th style={th}>Xe</th>
                <th style={th}>Biển số</th>
                <th style={th}>Loại</th>
                <th style={th}>Số chỗ</th>
                <th style={th}>Giá gốc/ngày</th>
                <th style={th}>Trạng thái</th>
                <th style={th}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {cars.map((car) => {
                const id = car.Id ?? car.id;
                return (
                  <tr key={id}>
                    <td style={td}><strong>{car.Brand ?? car.brand} {car.Model ?? car.model}</strong></td>
                    <td style={td} data-label="Biển số">{car.LicensePlate ?? car.licensePlate}</td>
                    <td style={td} data-label="Loại">{carTypeLabel(car.CarType ?? car.carType)}</td>
                    <td style={td} data-label="Số chỗ">{car.Seats ?? car.seats}</td>
                    <td style={td} data-label="Giá gốc/ngày">{Number(car.BasePricePerDay ?? car.basePricePerDay).toLocaleString('vi-VN')}đ</td>
                    <td style={td} data-label="Trạng thái">
                      {normalizeCarStatus(car.Status ?? car.status) === 'ChoDuyet'
                        ? <span style={{ background: '#fef3c7', color: '#92400e', padding: '2px 8px', borderRadius: 999, fontSize: '0.8rem' }}>{carStatusLabel(car.Status ?? car.status)}</span>
                        : carStatusLabel(car.Status ?? car.status)}
                    </td>
                    <td style={td}>
                      <fieldset className="fleet-actions" disabled={!!pending} aria-label={`Thao tác xe ${car.LicensePlate ?? car.licensePlate}`}>
                        {isAdmin && normalizeCarStatus(car.Status ?? car.status) === 'ChoDuyet' && (
                          <button type="button" className="btn btn-primary" onClick={() => { setApprovalError(''); setApproving(car); }}>Duyệt</button>
                        )}
                        <button type="button" className="btn" onClick={(e) => openEdit(car, e.currentTarget)}>Sửa</button>
                        <button type="button" className="btn" onClick={(e) => openEdit(car, e.currentTarget, true)}>Ảnh xe</button>
                        {isAdmin && <button type="button" className="btn" onClick={() => handleDelete(car)} style={{ color: '#b91c1c' }}>Xóa</button>}
                      </fieldset>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {!listError && totalPages > 1 && (
          <div className="fleet-actions fleet-pagination">
            <button type="button" className="btn" disabled={!!pending || loading || page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
            <span>Trang {page}/{totalPages}</span>
            <button type="button" className="btn" disabled={!!pending || loading || page >= totalPages} onClick={() => setPage(page + 1)}>Sau</button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminCarsPage;
