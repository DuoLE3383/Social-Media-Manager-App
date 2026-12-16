import Shell from '../components/Shell';
import data from '../lib/clips.json';

export default function Page() {
  return <Shell meta={data.meta} clips={data.clips} />;
}
