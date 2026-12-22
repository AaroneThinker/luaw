-- Saver photos and national ID images: the columns now hold file storage
-- keys, not URLs. Renamed so nothing already stored is lost.

ALTER TABLE `saver_profiles` RENAME COLUMN `photoUrl` TO `photoKey`,
    RENAME COLUMN `nationalIdPhotoUrl` TO `nationalIdPhotoKey`;
