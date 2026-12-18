// Gộp 100 clip chiến dịch (clips.json) + series 2 "Một phút điềm tĩnh" (clips2.json).
import data1 from './clips.json' with { type: 'json' };
import data2 from './clips2.json' with { type: 'json' };

export const CLIPS = [...data1.clips, ...data2.clips];
export const SERIES_NAMES = [...(data1.meta.series_names || []), data2.series_name];
