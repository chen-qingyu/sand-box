#ifndef SATELLITETRACK_H
#define SATELLITETRACK_H

#include <QTimer>
#include <QWidget>

namespace Ui
{
class SatelliteTrack;
}

class SatelliteTrack : public QWidget
{
    Q_OBJECT

public:
    explicit SatelliteTrack(QWidget* parent = nullptr);
    ~SatelliteTrack();

private:
    Ui::SatelliteTrack* ui;

    QTimer* m_timer;

private slots:
    void displayPosition();
};

#endif // SATELLITETRACK_H
