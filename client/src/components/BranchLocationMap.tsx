import { useState } from "react";
import { MapView } from "@/components/Map";

const branchAddress = "مطعم أصل اللؤلؤة، طريق الأمير سلطان بن عبدالعزيز، حي العليا، الرياض، المملكة العربية السعودية";

export function BranchLocationMap() {
  const [locationNotFound, setLocationNotFound] = useState(false);

  function locateBranch(map: google.maps.Map) {
    new google.maps.Geocoder().geocode({ address: branchAddress }, (results, status) => {
      const location = results?.[0]?.geometry.location;
      if (status !== google.maps.GeocoderStatus.OK || !location) {
        setLocationNotFound(true);
        return;
      }

      map.setCenter(location);
      map.setZoom(16);
      new google.maps.Marker({ map, position: location, title: "مطعم أصل اللؤلؤة — فرع العليا" });
      setLocationNotFound(false);
    });
  }

  return (
    <div className="branch-map-frame" aria-label="خريطة موقع مطعم أصل اللؤلؤة في العليا بالرياض">
      <MapView
        className="branch-map-canvas"
        initialCenter={{ lat: 24.7136, lng: 46.6753 }}
        initialZoom={13}
        onMapReady={locateBranch}
      />
      {locationNotFound && <p className="branch-map-note" role="status">تعذّر تحديد الفرع على الخريطة. استخدم زر الاتجاهات لفتح الموقع في Google Maps.</p>}
    </div>
  );
}
