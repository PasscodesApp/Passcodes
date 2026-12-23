# Passcodes

> [!WARNING]
> It is just an open source project. And is current under active development.
> Please, consider using it for fun, and not for real password management. (until we officially release a stable release)
>
> Cuz, by default **`data is stored unencrypted`**. Optional encryption for your usernames, passwords and notes is now available in Settings -> Encryption, but it isn't on by default yet. Android Autofill and the app's own biometric unlock both support it too, behind a separate "Unlock with biometrics" opt-in on the same screen (see `AGENT.md`).

<div align="center">

  <img width="512" height="250" alt="passcodes play store banner" src="https://github.com/user-attachments/assets/88e63483-9930-4ce0-a01e-4564e18b3c71" />

![Static Badge](https://img.shields.io/badge/Release-BETA-pink)
![Visitor Counter (@hehuapei/visitor-badge)](https://visitor-badge.laobi.icu/badge?page_id=JeelDobariya38.Passcodes&format=true)

<a href="https://komistore.app/app/?repo=PasscodesApp/Passcodes"><img height="60" src="assets/images/komi-store.png" /></a>
<a href="https://github.com/PasscodesApp/Passcodes/releases/latest"><img height="60" src="assets/images/github-store.svg" /></a>

</div>

An app that take down the headache of remembering passwords. It is an open source solution that help you in keeping your passwords safe and secure, in your own local storage without ever needing to push them to the cloud.

[Visit Website](https://passcodesapp.github.io/Passcodes-Website/)

## Stats

only accessible for contributors, with a access token in [star-history.com](https://www.star-history.com)

</summary>

### Star History

<a href="https://www.star-history.com/?repos=PasscodesApp%2FPasscodes&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=PasscodesApp/Passcodes&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=PasscodesApp/Passcodes&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=PasscodesApp/Passcodes&type=date&legend=top-left" />
 </picture>
</a>

</details>

## Screen Shots

<img style="max-height: 500px; padding-right: 10px" src="https://github.com/user-attachments/assets/b6407ba3-be7f-4a5b-9e17-8e201ecf2ff3" />
<img style="max-height: 500px; padding-right: 10px" src="https://github.com/user-attachments/assets/930c18aa-7e38-4a56-a8e4-f5f1d2ee6e38" />
<img style="max-height: 500px; padding-right: 10px" src="https://github.com/user-attachments/assets/135f29cb-97ed-4cc3-acd6-4a606e9d8844" />
<img style="max-height: 500px; padding-right: 10px" src="https://github.com/user-attachments/assets/0c84450e-608d-4845-8771-2adba562e48d" />

## Features

- [x] Intuitive UI.
- [ ] Update Checkers & Manager.
- [x] Password Management.
- [x] Autofill.
- [ ] Secure File. (Least Priority, Because it includes permission. Which, I am as developer not
      familiar with 😂)
  - Could be Image. (JPG. PNG ....)
  - Could be Video.
  - Could be any Binary File. (more like won't be a text file)
- [ ] Other Secret Info Management.
  - Could be note. (txt file)
  - Could be any info that can encode as key & value.
    ```json
    {
      "key": "SECRET API KEY",
      "content": "qwerty-let-say",
      "created-at": "...",
      "updated-at": "..."
    }
    ```
- [ ] NON Secret Info Store.
- [x] Encryption and Decryption. (field-level DB encryption for username/password/notes, optional and off by default; Autofill and the app's own biometric unlock both support it behind a separate opt-in)
- [ ] Backup Manager.
- [x] Import/Export Passwords.
- [ ] Extensivity with custom database.
- [ ] Multiple Language Translation.
- [ ] Theme & Customization.
- [ ] Key Manager.
- [ ] Multi Platform Support.

## Installation Steps

1. Go to [our github repository release page](https://github.com/PasscodesApp/Passcodes/releases/latest).

2. Download the APK from your phone. If don't know the architecture of phone, then download APK file
   that has universal in its name.

3. Install the APK and then you can use the app.

It was most shortest and sweetest description (I have ever crafted), For more detailed description,
see the file [installing.md](https://passcodesapp.github.io/Passcodes-Docs/user-docs/installing/)
in `PasscodesApp/Passcodes-Docs`.

## Download Verification

Passcodes publishes Android builds through its official GitHub repository and supported distribution channels. You can verify the signing certificate of a downloaded binary to check whether it matches the expected Passcodes signing identity.

**Official download sources**

- [GitHub Releases](https://github.com/PasscodesApp/Passcodes/releases/latest)
- [Komi Store](https://komistore.app/app/?repo=PasscodesApp/Passcodes)

### Official signing certificate

Production APKs and Android App Bundles (AABs) signed with the project's current release key should match the following certificate fingerprints.

| Property            | Value                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| Certificate owner   | `CN=Jeel Dobariya, OU=Community, O=Community, L=Rajkot, ST=Gujarat, C=IN`                         |
| Signature algorithm | `SHA256withRSA`                                                                                   |
| Public key          | RSA, 2048-bit                                                                                     |
| SHA-256 fingerprint | `84:10:8E:1E:49:3B:8C:02:7D:ED:99:BD:73:64:B9:9F:0E:41:8D:8B:D2:2F:06:B8:C4:3C:1A:76:5B:CD:30:8F` |
| SHA-1 fingerprint   | `F9:55:65:08:7E:BD:15:17:15:C6:CE:D6:FB:27:18:76:EF:34:33:0E`                                     |

These fingerprints identify the expected signing certificate, not the individual APK or AAB file.

## Upgrading Steps

1. Open currently installed passcodes app in your phone.

2. On main screen or sometimes under settings screen, you will find version infomation.

3. Get this version infomation and compare it with [latest release in our github repository](https://github.com/PasscodesApp/Passcodes/releases/latest).

4. If there is a new release on GitHub.

5. Download the APK from your phone. If don't know the architecture of phone, then download APK file that has universal in its name.

6. Install the APK, the prompt from android will say "upgrade" and the app will updated.

## Building The App

1.  Clone the repository on your machine.

    ```bash
    git clone https://github.com/PasscodesApp/Passcodes.git && cd Passcodes
    ```

2.  Install Dependency.

    ```bash
    npm install
    ```

    - NOTE: It is recommend to run expo doctor.

      ```bash
      npx expo-doctor
      ```

3.  Use Expo Go. [download app from here](https://expo.dev/go)

    ```bash
    npm start
    ```

    - NOTE: use expo go that comptitable with the app.. please check the sdk and download from expo go from website. not from store pages..

    - NOTE: This expo go shouldn;t be use if wanna contibute to the repository it for testing & prototyping.. in such cases use dev build.

      ```bash
      npm run build:develop
      ```

It was a general, intuitive, short and sweet description, For more detailed description, Visit the
file [building.md](https://passcodesapp.github.io/Passcodes-Docs/dev-docs/building/) in
`PasscodesApp/Passcodes-Docs`.

## Contribution Are Appreciated!!!

By contributing to project you, accept
the:

- [Terms For Contributions](https://github.com/PasscodesApp/Passcodes-Docs/blob/main/docs/contributing/terms-for-contributions.md)
- [CONTRIBUTING.md](https://github.com/PasscodesApp/Passcodes-Docs/blob/main/docs/contributing/CONTRIBUTING.md)
- [MIT License](https://github.com/PasscodesApp/Passcodes-Docs/blob/main/docs/contributing/LICENSE.md).

## Security Policy

Available over at [PasscodesApp/Passcodes-Docs](https://passcodesapp.github.io/Passcodes-Docs/SECURITY/).

## License

Passcodes Project is licensed
under [MIT](https://passcodesapp.github.io/Passcodes-Docs/LICENSE/) License.
Downloading or using the app or any associated stuff would mean that you are okay and have accepted the license's terms.

## Contact Us

- [Discord community](https://discord.gg/kSSkYq7KAQ)
- [Changelog](https://passcodesapp.github.io/Passcodes-Website/changelog/)
