import { useState, useEffect, useRef } from 'react';

export function useNetworkQuality(sendTransport) {
  const [quality, setQuality] = useState(null); // 1 | 2 | 3 | null
  const intervalRef = useRef(null);

  useEffect(() => {
    if (!sendTransport) return;

    const checkQuality = async () => {
      try {
        const stats = await sendTransport.getStats();
        let totalRtt = 0;
        let rttCount = 0;

        stats.forEach((stat) => {
          if (stat.type === 'remote-inbound-rtp' && stat.roundTripTime !== undefined) {
            totalRtt += stat.roundTripTime * 1000; // convert to ms
            rttCount++;
          }
        });

        if (rttCount === 0) {
          setQuality(null);
          return;
        }

        const avgRtt = totalRtt / rttCount;

        if (avgRtt < 100) setQuality(3);
        else if (avgRtt < 250) setQuality(2);
        else setQuality(1);
      } catch {
        setQuality(null);
      }
    };

    intervalRef.current = setInterval(checkQuality, 3000);
    checkQuality();

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [sendTransport]);

  return quality;
}
