// Client-safe prompt helpers (no server SDK imports)

export const CHARACTER_DESC_VI =
  'Nữ khoảng 28 tuổi, da trắng sáng, mặt xinh, nét thanh tú, đeo kính gọng mảnh màu vàng hồng, tóc đen dài suôn, mặc áo sáng màu be trắng, ngồi trong phòng sáng sạch, ánh sáng ấm mềm, nhìn thẳng camera, giọng trầm, chậm, nhẹ, điềm, ngắt câu có nhịp.';

export function buildVideoPrompt({ clip, withImage }) {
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
