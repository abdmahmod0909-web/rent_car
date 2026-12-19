import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BackblazeStorageService } from './backblaze-storage.service';
import { FilesController } from './files.controller';
import { LocalStorageService } from './local-storage.service';
import { CloudinaryStorageService } from './cloudinary-storage.service';
import { StorageService } from './storage.service';

@Global()
@Module({
  controllers: [FilesController],
  providers: [
    LocalStorageService,
    {
      provide: StorageService,
      inject: [ConfigService, LocalStorageService],
      useFactory: (config: ConfigService, local: LocalStorageService): StorageService => {
        switch (config.get('STORAGE_DRIVER')) {
          case 'backblaze': return new BackblazeStorageService(config);
          case 'cloudinary': return new CloudinaryStorageService(config);
          default: return local;
        }
      },
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
