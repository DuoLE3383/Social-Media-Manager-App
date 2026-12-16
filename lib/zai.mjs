import ZAI from 'z-ai-web-dev-sdk';

let cached = null;

export async function getZAI() {
  if (!cached) {
    try {
      cached = await ZAI.create();
    } catch (e) {
      if (/Configuration file not found|not found or invalid/i.test(String(e?.message))) {
        throw new Error(
          'Máy chủ chưa cấu hình AI (thiếu file .z-ai-config) — tính năng tạo video, giọng đọc và ảnh nhân vật chỉ chạy trên máy chủ đã cấu hình. Bản local vẫn dùng được bình thường.'
        );
      }
      throw e;
    }
  }
  return cached;
}

export const CHARACTER_PROMPT_EN =
  'Portrait photo, vertical 9:16 composition: a beautiful Vietnamese woman around 28 years old, fair white skin, delicate elegant facial features, wearing thin rose-gold framed glasses, long straight black hair, light beige-white top, sitting in a bright clean minimalist room, warm soft golden lighting, looking directly at the camera with a calm serene confident expression, realistic photography, soft depth of field';

export const CHARACTER_DESC_VI =
  'Nữ khoảng 28 tuổi, da trắng sáng, mặt xinh, nét thanh tú, đeo kính gọng mảnh màu vàng hồng, tóc đen dài suôn, mặc áo sáng màu be trắng, ngồi trong phòng sáng sạch, ánh sáng ấm mềm, nhìn thẳng camera, giọng trầm, chậm, nhẹ, điềm, ngắt câu có nhịp.';

export function buildVideoPrompt({ clip, mode, withImage }) {
  const theme = `Theme of this clip: "${clip.title}" — ${clip.punchline}`;
  if (withImage) {
    return (
      'The same woman from the reference image sits in the same bright clean room with warm soft light, ' +
      'looks directly into the camera and speaks calmly and confidently, gentle natural facial expressions, ' +
      'subtle hand gestures, slight head movements, steady medium close-up shot, vertical 9:16 composition. ' +
      theme
    );
  }
  return (
    'A beautiful Vietnamese woman around 28 years old, fair white skin, delicate elegant facial features, ' +
    'wearing thin rose-gold framed glasses, long straight black hair, light beige-white top, ' +
    'sitting in a bright clean minimalist room with warm soft golden light, looking directly into the camera, ' +
    'speaking calmly and confidently with gentle natural facial expressions and subtle hand gestures, ' +
    'steady medium close-up shot, vertical 9:16 composition. ' +
    theme
  );
}
