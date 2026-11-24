import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  Modal,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useHikesStore } from '../store/hikesStore';
import { Hike } from '../types';
import Toast, { ToastHandle } from './Toast';
import { isISODate } from '../utils/dateRange';
import type { SavedHikeLike } from './HikePermitModal';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from './ModalScrim';
import {
  DatePickerModal,
  TimePickerModal,
  formatDisplayDate,
  formatDisplayTime,
} from './PickerModals';

const GOLD = '#C9A96E';
const NAVY = '#0E1520';
const ICON_GOLD = 'rgba(201,169,110,0.55)';
const PLACEHOLDER = 'rgba(255,255,255,0.22)';

const isValidPhilippineMobile = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return /^09\d{9}$/.test(digits) || /^639\d{9}$/.test(digits);
};

const parseEmergencyContact = (value: string) => {
  const phoneMatch = value.match(/(?:\+?63|0)[\s()-]*9(?:[\s()-]*\d){9}/);
  if (!phoneMatch || !isValidPhilippineMobile(phoneMatch[0])) {
    return { name: value.trim(), phone: '' };
  }

  return {
    name: value
      .replace(phoneMatch[0], '')
      .replace(/\s*(?:[,&|–—-]\s*)+$/, '')
      .trim(),
    phone: phoneMatch[0].trim(),
  };
};

const getDateParts = (isoDate: string) => {
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;

  const month = date.toLocaleDateString('en-US', { month: 'long' });
  return {
    day: date.getDate(),
    month,
    year: date.getFullYear(),
  };
};

const formatFullDate = (isoDate: string) => {
  const parts = getDateParts(isoDate);
  return parts ? `${parts.month} ${parts.day}, ${parts.year}` : formatDisplayDate(isoDate);
};

const formatHikeDateRange = (startDate: string, endDate: string) => {
  const start = getDateParts(startDate);
  const end = getDateParts(endDate);
  if (!start || !end || startDate === endDate) return formatFullDate(startDate);
  if (start.year === end.year && start.month === end.month) {
    return `${start.month} ${start.day}-${end.day}, ${start.year}`;
  }
  if (start.year === end.year) {
    return `${start.month} ${start.day} - ${end.month} ${end.day}, ${end.year}`;
  }
  return `${start.month} ${start.day}, ${start.year} - ${end.month} ${end.day}, ${end.year}`;
};

interface HikeFormData {
  date: string;
  end_date: string;
  start_time: string;
  end_time: string;
  tagalongs: string;
  contact_number: string;
  emergency_contact_name: string;
  emergency_contact_number: string;
}

type HikeTextField =
  | 'tagalongs'
  | 'contact_number'
  | 'emergency_contact_name'
  | 'emergency_contact_number';

const buildInitialForm = (date: string): HikeFormData => ({
  date,
  end_date: '',
  start_time: '08:00',
  end_time: '16:00',
  tagalongs: '1',
  contact_number: '',
  emergency_contact_name: '',
  emergency_contact_number: '',
});

type OverlayKind = 'none' | 'info' | 'endDate' | 'startTime' | 'endTime';

interface HikeFormModalProps {
  visible: boolean;
  onClose: () => void;
  editingHike: Hike | null;
  defaultDate: string;
  mountainId?: string | null;
  onSaved?: (mode: 'created' | 'updated', hike: SavedHikeLike) => void;
}

// Centered, landscape-oriented add/edit modal shared by Calendar and Hikes.
export default function HikeFormModal({
  visible,
  onClose,
  editingHike,
  defaultDate,
  mountainId,
  onSaved,
}: HikeFormModalProps) {
  const { createHike, updateHike, isLoading } = useHikesStore();
  const { width, height } = useWindowDimensions();
  const cardWidth = Math.min(480, width - 40);
  const stacked = cardWidth < 400; // narrow screens: one column instead of two

  const [formData, setFormData] = useState<HikeFormData>(buildInitialForm(defaultDate));
  const [overlay, setOverlay] = useState<OverlayKind>('none');
  const toastRef = useRef<ToastHandle>(null);
  const formWasVisible = useRef(false);
  const initializedHikeId = useRef<string | null>(null);
  const requestedTextField = useRef<HikeTextField | null>(null);
  const endTimeWasSelected = useRef(false);
  const textFieldRefs = useRef<Record<HikeTextField, TextInput | null>>({
    tagalongs: null,
    contact_number: null,
    emergency_contact_name: null,
    emergency_contact_number: null,
  });

  const markTextFieldTouched = (field: HikeTextField) => {
    requestedTextField.current = field;
  };
  const preserveTextFieldFocus = (focusedField: HikeTextField) => {
    const requestedField = requestedTextField.current;
    if (!requestedField) {
      requestedTextField.current = focusedField;
    } else if (requestedField !== focusedField) {
      textFieldRefs.current[requestedField]?.focus();
    }
  };

  // Reset the form fresh every time the modal opens, whether that's a new
  // hike or an existing one being edited.
  useEffect(() => {
    if (!visible) {
      formWasVisible.current = false;
      requestedTextField.current = null;
      return;
    }
    const hikeId = editingHike?.id ?? null;
    if (formWasVisible.current && initializedHikeId.current === hikeId) return;
    formWasVisible.current = true;
    initializedHikeId.current = hikeId;
    requestedTextField.current = null;

    setOverlay('none');
    if (editingHike) {
      const emergencyContact = parseEmergencyContact(editingHike.emergency_contact);
      setFormData({
        date: editingHike.date,
        end_date:
          editingHike.end_date && editingHike.end_date !== editingHike.date
            ? editingHike.end_date
            : '',
        start_time: editingHike.start_time,
        end_time: editingHike.end_time,
        tagalongs: editingHike.tagalongs.toString(),
        contact_number: editingHike.contact_number,
        emergency_contact_name: emergencyContact.name,
        emergency_contact_number: emergencyContact.phone,
      });
    } else {
      setFormData(buildInitialForm(defaultDate));
    }
  }, [visible, editingHike, defaultDate]);

  const openOverlay = (kind: OverlayKind) => {
    requestedTextField.current = null;
    Keyboard.dismiss();
    setOverlay(kind);
  };
  const closeOverlay = () => {
    requestedTextField.current = null;
    setOverlay('none');
  };
  const closeEndTimeOverlay = () => {
    requestedTextField.current = null;
    const shouldShowInfo = endTimeWasSelected.current;
    endTimeWasSelected.current = false;
    setOverlay(shouldShowInfo ? 'info' : 'none');
  };
  const contactNumberHasInput = formData.contact_number.trim().length > 0;
  const contactNumberIsComplete = isValidPhilippineMobile(formData.contact_number);
  const emergencyNumberHasInput = formData.emergency_contact_number.trim().length > 0;
  const emergencyNumberIsComplete = isValidPhilippineMobile(formData.emergency_contact_number);

  const handleSave = async () => {
    requestedTextField.current = null;
    if (formData.end_date) {
      if (!isISODate(formData.end_date)) {
        toastRef.current?.show({
          type: 'error',
          title: 'Invalid end date',
          message: 'Pick an end date, or leave it blank for a single-day hike.',
        });
        return;
      }
      if (formData.end_date < formData.date) {
        toastRef.current?.show({
          type: 'error',
          title: 'Invalid date range',
          message: 'End date cannot be before the start date.',
        });
        return;
      }
    }

    if (
      !formData.contact_number.trim() ||
      !formData.emergency_contact_name.trim() ||
      !formData.emergency_contact_number.trim()
    ) {
      toastRef.current?.show({
        type: 'error',
        title: 'Missing info',
        message: 'Contact number, emergency contact name, and phone number are required.',
      });
      return;
    }
    if (!contactNumberIsComplete || !emergencyNumberIsComplete) {
      toastRef.current?.show({
        type: 'error',
        title: 'Invalid contact number',
        message: 'Both numbers must be complete Philippine mobile numbers starting with 09 or +639.',
      });
      return;
    }

    const hikeData = {
      date: formData.date,
      end_date: formData.end_date || null,
      start_time: formData.start_time,
      end_time: formData.end_time,
      tagalongs: parseInt(formData.tagalongs) || 1,
      contact_number: formData.contact_number,
      emergency_contact: `${formData.emergency_contact_name.trim()} · ${formData.emergency_contact_number.trim()}`,
      mountain_id: editingHike?.mountain_id || mountainId,
    };

    if (editingHike) {
      const { error } = await updateHike(editingHike.id, hikeData);
      if (error) {
        toastRef.current?.show({ type: 'error', title: 'Could not update hike', message: error });
      } else {
        onClose();
        onSaved?.('updated', hikeData);
      }
    } else {
      const { error } = await createHike(hikeData);
      if (error) {
        toastRef.current?.show({ type: 'error', title: 'Could not schedule hike', message: error });
      } else {
        onClose();
        onSaved?.('created', hikeData);
      }
    }
  };

  const hasRange = !!formData.end_date && formData.end_date !== formData.date;
  const rowStyle = [styles.row, stacked && styles.rowStacked];

  return (
    <Modal
      {...FULLSCREEN_MODAL_PROPS}
      animationType="fade"
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={{ flex: 1 }}>
        <ModalScrim color="rgba(4,8,13,0.72)" />
        <KeyboardAvoidingView
          style={[styles.modalOverlay, { backgroundColor: 'transparent' }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!isLoading) onClose();
          }}
          accessible={false}
        />
        <View style={[styles.modalCard, { maxHeight: height - 24 }]}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <View style={styles.headerBadge}>
              <Ionicons name="calendar-outline" size={14} color={GOLD} />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.modalTitle}>{editingHike ? 'Edit Hike' : 'New Hike'}</Text>
              <Text style={styles.modalSubtitle} numberOfLines={1}>
                {formatHikeDateRange(formData.date, hasRange ? formData.end_date : formData.date)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleSave}
              disabled={isLoading}
              style={[styles.headerSaveBtn, isLoading && styles.headerSaveBtnDisabled]}
              accessibilityRole="button"
              accessibilityLabel={editingHike ? 'Update hike' : 'Schedule hike'}
            >
              <Ionicons
                name={editingHike ? 'save-outline' : 'add-circle-outline'}
                size={15}
                color={isLoading ? 'rgba(255,255,255,0.4)' : NAVY}
              />
              <Text style={[styles.headerSaveText, isLoading && styles.headerSaveTextDisabled]}>
                {isLoading ? 'Saving…' : editingHike ? 'Update Hike' : 'Schedule Hike'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Body */}
          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={styles.modalBody}
            keyboardShouldPersistTaps="handled"
            removeClippedSubviews={false}
            showsVerticalScrollIndicator={false}
          >
            {/* Row 1: Time | End date */}
            <View style={rowStyle}>
              <View style={styles.cell}>
                <View style={styles.labelRow}>
                  <Text style={styles.fieldGroupLabel}>Time</Text>
                  <TouchableOpacity
                    onPress={() => openOverlay('info')}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel="Important: get home on time"
                    style={styles.infoBtn}
                  >
                    <Ionicons name="information-circle" size={14} color={GOLD} />
                  </TouchableOpacity>
                </View>
                <View style={styles.timeRow}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    style={[styles.inputWrap, styles.timeInput]}
                    onPress={() => openOverlay('startTime')}
                  >
                    <Text style={styles.inputPrefix}>From</Text>
                    <Text style={styles.timeValue} numberOfLines={1}>
                      {formatDisplayTime(formData.start_time) || 'Set'}
                    </Text>
                  </TouchableOpacity>
                  <Ionicons name="arrow-forward" size={12} color="rgba(255,255,255,0.25)" />
                  <TouchableOpacity
                    activeOpacity={0.8}
                    style={[styles.inputWrap, styles.timeInput]}
                    onPress={() => {
                      endTimeWasSelected.current = false;
                      openOverlay('endTime');
                    }}
                  >
                    <Text style={styles.inputPrefix}>To</Text>
                    <Text style={styles.timeValue} numberOfLines={1}>
                      {formatDisplayTime(formData.end_time) || 'Set'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.cell}>
                <Text style={[styles.fieldGroupLabel, styles.endDateLabel]}>
                  End date (optional)
                </Text>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.inputWrap}
                  onPress={() => openOverlay('endDate')}
                >
                  <Ionicons name="calendar-outline" size={14} color={ICON_GOLD} style={styles.inputIcon} />
                  <Text
                    style={[styles.input, styles.dateText]}
                    numberOfLines={1}
                  >
                    {formatFullDate(formData.end_date || formData.date)}
                  </Text>
                  {formData.end_date ? (
                    <TouchableOpacity
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      onPress={() => setFormData({ ...formData, end_date: '' })}
                    >
                      <Ionicons name="close-circle" size={16} color="rgba(255,255,255,0.35)" />
                    </TouchableOpacity>
                  ) : (
                    <Ionicons name="chevron-down" size={14} color="rgba(255,255,255,0.3)" />
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Row 2: Group | Contact */}
            <View style={rowStyle}>
              <View style={styles.cell}>
                <Text style={styles.fieldGroupLabel}>Group</Text>
                <View
                  style={styles.inputWrap}
                  onTouchStartCapture={() => markTextFieldTouched('tagalongs')}
                >
                  <Ionicons name="people-outline" size={14} color={ICON_GOLD} style={styles.inputIcon} />
                  <TextInput
                    ref={(ref) => { textFieldRefs.current.tagalongs = ref; }}
                    style={styles.input}
                    value={formData.tagalongs}
                    onChangeText={(text) => setFormData((previous) => ({ ...previous, tagalongs: text }))}
                    onFocus={() => preserveTextFieldFocus('tagalongs')}
                    keyboardType="number-pad"
                    placeholder="Number of tagalongs"
                    placeholderTextColor={PLACEHOLDER}
                  />
                </View>
              </View>

              <View style={styles.cell}>
                <Text style={styles.fieldGroupLabel}>Contact *</Text>
                <View
                  onTouchStartCapture={() => markTextFieldTouched('contact_number')}
                  style={[
                    styles.inputWrap,
                    contactNumberHasInput
                      ? contactNumberIsComplete
                        ? styles.inputWrapValid
                        : styles.inputWrapInvalid
                      : undefined,
                  ]}
                >
                  <Ionicons name="call-outline" size={14} color="rgba(110,175,138,0.7)" style={styles.inputIcon} />
                  <TextInput
                    ref={(ref) => { textFieldRefs.current.contact_number = ref; }}
                    style={styles.input}
                    value={formData.contact_number}
                    onChangeText={(text) =>
                      setFormData((previous) => ({
                        ...previous,
                        contact_number: text.replace(/[^\d+\s()-]/g, ''),
                      }))
                    }
                    onFocus={() => preserveTextFieldFocus('contact_number')}
                    keyboardType="phone-pad"
                    placeholder="Your contact number"
                    placeholderTextColor={PLACEHOLDER}
                    accessibilityLabel="Your contact number"
                  />
                </View>
                {contactNumberHasInput ? (
                  <Text style={contactNumberIsComplete ? styles.phoneValid : styles.phoneInvalid}>
                    {contactNumberIsComplete
                      ? '✓ Valid Philippine mobile number'
                      : 'Enter a complete number starting with 09 or +639.'}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Emergency contact */}
            <View style={[styles.cell, styles.cellLast]}>
              <Text style={styles.fieldGroupLabel}>Emergency contact *</Text>
              <View style={styles.emergencyContactRow}>
                <View
                  style={[styles.inputWrap, styles.emergencyContactInput]}
                  onTouchStartCapture={() => markTextFieldTouched('emergency_contact_name')}
                >
                    <Ionicons name="person-outline" size={14} color="rgba(224,112,112,0.75)" style={styles.inputIcon} />
                    <TextInput
                  ref={(ref) => { textFieldRefs.current.emergency_contact_name = ref; }}
                    style={styles.input}
                    value={formData.emergency_contact_name}
                    onChangeText={(text) =>
                      setFormData((previous) => ({ ...previous, emergency_contact_name: text }))
                    }
                    onFocus={() => preserveTextFieldFocus('emergency_contact_name')}
                    placeholder="Contact Name"
                    placeholderTextColor={PLACEHOLDER}
                    accessibilityLabel="Emergency contact name"
                  />
                </View>
                <View style={styles.emergencyNumberCell}>
                  <View
                    onTouchStartCapture={() => markTextFieldTouched('emergency_contact_number')}
                    style={[
                      styles.inputWrap,
                      emergencyNumberHasInput
                        ? emergencyNumberIsComplete
                          ? styles.inputWrapValid
                          : styles.inputWrapInvalid
                        : undefined,
                    ]}
                  >
                    <Ionicons name="call-outline" size={14} color="rgba(224,112,112,0.75)" style={styles.inputIcon} />
                    <TextInput
                      ref={(ref) => { textFieldRefs.current.emergency_contact_number = ref; }}
                      style={styles.input}
                      value={formData.emergency_contact_number}
                      onChangeText={(text) =>
                        setFormData((previous) => ({
                          ...previous,
                          emergency_contact_number: text.replace(/[^\d+\s()-]/g, ''),
                        }))
                      }
                      onFocus={() => preserveTextFieldFocus('emergency_contact_number')}
                      keyboardType="phone-pad"
                      placeholder="Contact Number"
                      placeholderTextColor={PLACEHOLDER}
                      accessibilityLabel="Emergency contact phone number"
                    />
                  </View>
                  {emergencyNumberHasInput ? (
                    <Text style={emergencyNumberIsComplete ? styles.phoneValid : styles.phoneInvalid}>
                      {emergencyNumberIsComplete
                        ? '✓ Valid number'
                        : 'Use 09… or +639…'}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          </ScrollView>
        </View>

        {/* Info warning popup (own Modal so it always sits in front) */}
        <Modal
          {...FULLSCREEN_MODAL_PROPS}
          animationType="fade"
          visible={overlay === 'info'}
          onRequestClose={closeOverlay}
        >
          <View style={styles.popupLayer}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeOverlay} />
            <View style={styles.popupCard}>
              <View style={styles.warnBadge}>
                <Ionicons name="alert-circle" size={26} color={GOLD} />
              </View>
              <Text style={styles.popupTitle}>Get home on time</Text>
              <Text style={styles.popupBody}>
                At your planned end time
                {formData.end_time ? ` (${formatDisplayTime(formData.end_time)})` : ''}, Saka will
                show a safety check so you can confirm you made it home. If you choose “Not home
                yet,” Saka will check in every 30 minutes until you confirm you’re home. Phone
                notifications require notification permission.
              </Text>
              <TouchableOpacity style={styles.popupBtn} onPress={closeOverlay}>
                <Text style={styles.popupBtnText}>Got it</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Shared styled pickers */}
        <DatePickerModal
          visible={overlay === 'endDate'}
          title="Select end date"
          value={formData.end_date}
          minDate={formData.date}
          rangeStart={formData.date}
          clearLabel="Same day"
          onSelect={(iso) => setFormData((prev) => ({ ...prev, end_date: iso }))}
          onClear={() => setFormData((prev) => ({ ...prev, end_date: '' }))}
          onClose={closeOverlay}
        />
        <TimePickerModal
          visible={overlay === 'startTime'}
          title="Start time"
          value={formData.start_time}
          onSelect={(v) => setFormData((prev) => ({ ...prev, start_time: v }))}
          onClose={closeOverlay}
        />
        <TimePickerModal
          visible={overlay === 'endTime'}
          title="End time"
          value={formData.end_time}
          onSelect={(v) => {
            endTimeWasSelected.current = true;
            setFormData((prev) => ({ ...prev, end_time: v }));
          }}
          onClose={closeEndTimeOverlay}
        />

        <Toast ref={toastRef} />
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: NAVY,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },

  /* Header */
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  headerBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(201,169,110,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.25)',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  headerSaveBtn: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: GOLD,
  },
  headerSaveBtnDisabled: { backgroundColor: 'rgba(201,169,110,0.3)' },
  headerSaveText: { color: NAVY, fontWeight: '700', fontSize: 11 },
  headerSaveTextDisabled: { color: 'rgba(14,21,32,0.5)' },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  modalSubtitle: {
    color: 'rgba(201,169,110,0.8)',
    fontSize: 10,
    marginTop: 1,
  },

  /* Body / grid */
  bodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  modalBody: {
    paddingBottom: 2,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  rowStacked: {
    flexDirection: 'column',
    gap: 10,
  },
  cell: {
    flex: 1,
  },
  cellLast: {
    flex: 0,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  fieldGroupLabel: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 9,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  endDateLabel: { marginBottom: 9 },
  infoBtn: {
    marginBottom: 4,
    marginTop: -1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeInput: {
    flex: 1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    paddingHorizontal: 9,
  },
  inputWrapValid: { borderColor: 'rgba(95,190,135,0.8)' },
  inputWrapInvalid: {
    borderColor: '#E07070',
    shadowColor: '#E07070',
    shadowOpacity: 0.35,
    shadowRadius: 4,
  },
  emergencyContactRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  emergencyContactInput: { flex: .9, minWidth: 0 },
  emergencyNumberCell: { flex: 1, minWidth: 0 },
  inputIcon: {
    marginRight: 6,
  },
  inputPrefix: {
    color: 'rgba(201,169,110,0.7)',
    fontSize: 9,
    fontWeight: '600',
    marginRight: 5,
  },
  input: {
    flex: 1,
    paddingVertical: 6,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '500',
  },
  phoneValid: { color: '#78D49A', fontSize: 9, marginTop: 4 },
  phoneInvalid: { color: '#F08A8A', fontSize: 9, marginTop: 4 },
  timeValue: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '500',
  },
  dateText: {
    paddingVertical: 0,
  },
  /* Info popup */
  popupLayer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    backgroundColor: 'rgba(5,9,14,0.6)',
  },
  popupCard: {
    width: '100%',
    maxWidth: 300,
    backgroundColor: '#131C2A',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.3)',
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  warnBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(201,169,110,0.14)',
    marginBottom: 8,
  },
  popupTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 6,
  },
  popupBody: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 12,
  },
  popupBtn: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: GOLD,
  },
  popupBtnText: {
    color: NAVY,
    fontWeight: '700',
    fontSize: 12,
  },
});